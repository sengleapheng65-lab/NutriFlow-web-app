import { useEffect, useRef, useState } from "react";

import "../styles/NotificationMenu.css";

function NotificationMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div className="notification-menu" ref={menuRef}>
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="notification-menu-button"
        onClick={() => setIsOpen((open) => !open)}
      >
        <i className="bi bi-bell" aria-hidden="true" />
      </button>

      {isOpen && (
        <section className="notification-menu-panel" role="dialog" aria-label="Notifications">
          <div className="notification-menu-heading">
            <strong>Notifications</strong>
            <button type="button" onClick={() => setIsOpen(false)} aria-label="Close notifications">
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          </div>
          <div className="notification-menu-empty">
            <i className="bi bi-check2-circle" aria-hidden="true" />
            <strong>You’re all caught up</strong>
            <span>New nutrition reminders will appear here.</span>
          </div>
        </section>
      )}
    </div>
  );
}

export default NotificationMenu;
