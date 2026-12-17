import { Placeholder } from "../feedback/Placeholder"

// An activity row while the list loads: icon tile and three bars. Decorative; the list wrapper carries the label.
export const ActivityRowPlaceholder = () => (
  <li className="activity">
    <Placeholder shape="tile" className="activity-placeholder-icon" />
    <div className="activity-info">
      <Placeholder shape="bar" className="activity-placeholder-bar activity-placeholder-name" />
      <Placeholder shape="bar" className="activity-placeholder-bar activity-placeholder-meta" />
      <Placeholder shape="bar" className="activity-placeholder-bar activity-placeholder-figures" />
    </div>
  </li>
)
