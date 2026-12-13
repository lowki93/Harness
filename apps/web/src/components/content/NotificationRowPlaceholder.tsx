import { Placeholder } from "../feedback/Placeholder"

// A notification row while the list loads: icon tile, title bar, body bar and a short time bar. Decorative; the list
// wrapper carries the label.
export const NotificationRowPlaceholder = () => (
  <li className="notification notification-placeholder">
    <Placeholder shape="tile" className="notification-placeholder-icon" />
    <div className="notification-info">
      <Placeholder shape="bar" className="notification-placeholder-bar notification-placeholder-title" />
      <Placeholder shape="bar" className="notification-placeholder-bar notification-placeholder-body" />
      <Placeholder shape="bar" className="notification-placeholder-bar notification-placeholder-time" />
    </div>
  </li>
)
