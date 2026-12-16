"""FastAPI service that sends meal and nutrition-label images to Groq vision models."""

import base64
import hmac
import io
import json
import logging
import os
from pathlib import Path
from typing import List

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from groq import Groq
from PIL import Image
from pydantic import BaseModel, Field


load_dotenv(Path(__file__).with_name(".env"))

api_key = os.getenv("GROQ_API_KEY")
if not api_key:
    raise RuntimeError("GROQ_API_KEY is not configured")

# Shared secret that only the Spring Boot backend knows. Browsers never call this
# service directly, so it needs no CORS and cannot be used to spend the Groq key.
backend_secret = os.getenv("VISION_API_SECRET")
if not backend_secret:
    raise RuntimeError("VISION_API_SECRET is not configured")

MAX_IMAGE_BYTES = 10 * 1024 * 1024
logger = logging.getLogger("nutriflow.vision")

app = FastAPI(title="NutriFlow Food Vision API")
client = Groq(api_key=api_key)


class FoodItem(BaseModel):
    name: str = Field(description="Name of the food item detected")
    estimated_weight_g: float = Field(description="Estimated weight in grams")
    calories: int = Field(description="Estimated calories")
    protein_g: float = Field(description="Estimated grams of protein")
    carbs_g: float = Field(description="Estimated grams of carbohydrates")
    fat_g: float = Field(description="Estimated grams of fat")


class NutritionResponse(BaseModel):
    items: List[FoodItem]
    total_calories: int
    detected_allergens: List[str] = Field(
        description=(
            "Visible or likely allergens using only these lowercase keys: gluten, milk, "
            "eggs, peanuts, nuts, soybeans, fish, crustaceans, sesame-seeds. "
            "Return an empty list when none can be identified."
        )
    )
    confidence_explanation: str


class LabelNutritionResponse(BaseModel):
    product_name: str = Field(description="Product name if visible, otherwise Unknown product")
    serving_size: str = Field(description="Serving size exactly as printed on the label")
    calories: int = Field(description="Calories for the requested nutrition basis")
    protein_g: float = Field(description="Protein grams for the requested nutrition basis")
    carbs_g: float = Field(description="Total carbohydrate grams for the requested nutrition basis")
    fat_g: float = Field(description="Total fat grams for the requested nutrition basis")
    nutrition_basis: str = Field(description="Usually per serving, exactly as printed")
    confidence_explanation: str = Field(description="Brief note about any unclear values")


def require_backend(x_vision_api_key: str | None = Header(default=None)) -> None:
    """Reject any caller that does not present the backend's shared secret."""
    if not x_vision_api_key or not hmac.compare_digest(x_vision_api_key, backend_secret):
        raise HTTPException(status_code=401, detail="Unauthorized.")


async def read_image(file: UploadFile) -> bytes:
    """Read an uploaded image, enforcing the type and size limits before decoding it."""
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image.")
    image_bytes = await file.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")
    try:
        Image.open(io.BytesIO(image_bytes)).verify()
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded file is not a readable image.")
    return image_bytes


@app.get("/health")
def health_check():
    """Render health probe for the independent vision service."""
    return {"status": "ok"}


@app.post("/api/v1/nutrition", dependencies=[Depends(require_backend)], response_model=NutritionResponse)
async def analyze_food_image(file: UploadFile = File(...)):
    """Validate a meal image and return model-estimated nutrition for its visible foods."""
    image_bytes = await read_image(file)

    try:

        data_url = (
            f"data:{file.content_type};base64,"
            f"{base64.b64encode(image_bytes).decode('utf-8')}"
        )

        completion = client.chat.completions.create(
            model="qwen/qwen3.8-27b",
            temperature=0.2,
            max_tokens=700,
            response_format={"type": "json_object"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": (
                                "Analyze this food image. Identify all visible food items, "
                                "estimate portions, and estimate calories, protein, carbs, "
                                "and fat. Also identify visible or likely food allergens. "
                                "For example, an image of an egg should include `eggs` in "
                                "detected_allergens. Do not guess hidden ingredients; return "
                                "an empty list when an allergen cannot be identified. Keep the "
                                "response concise and return only valid JSON "
                                "matching this schema: "
                                f"{json.dumps(NutritionResponse.model_json_schema())}"
                            ),
                        },
                        {"type": "image_url", "image_url": {"url": data_url}},
                    ],
                }
            ],
        )

        content = completion.choices[0].message.content
        if not content:
            raise ValueError("The vision model returned an empty response.")
        return json.loads(content)
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Photo analysis failed")
        raise HTTPException(status_code=502, detail="Photo analysis failed. Please try again.") from error


@app.post("/api/v1/nutrition-label", dependencies=[Depends(require_backend)], response_model=LabelNutritionResponse)
async def analyze_nutrition_label(file: UploadFile = File(...)):
    """Read a packaged-food Nutrition Facts panel and return values for review."""
    image_bytes = await read_image(file)

    try:

        data_url = (
            f"data:{file.content_type};base64,"
            f"{base64.b64encode(image_bytes).decode('utf-8')}"
        )
        schema = LabelNutritionResponse.model_json_schema()
        completion = client.chat.completions.create(
            model="qwen/qwen3.8-27b",
            temperature=0.1,
            max_tokens=500,
            response_format={"type": "json_object"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": (
                                "Read the packaged food Nutrition Facts label in this image. "
                                "Return only values that are printed on the label; do not estimate "
                                "or infer missing values. Use the serving-size row as the nutrition "
                                "basis. If a required number is unreadable or absent, use 0 and "
                                "mention it in confidence_explanation. Return valid JSON matching "
                                f"this schema: {json.dumps(schema)}"
                            ),
                        },
                        {"type": "image_url", "image_url": {"url": data_url}},
                    ],
                }
            ],
        )

        content = completion.choices[0].message.content
        if not content:
            raise ValueError("The vision model returned an empty response.")
        return json.loads(content)
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Nutrition label reading failed")
        raise HTTPException(status_code=502, detail="Nutrition label reading failed. Please try again.") from error


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
