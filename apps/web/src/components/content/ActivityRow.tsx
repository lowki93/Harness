import type { StravaActivity } from "../../services/requests/strava"
import { formatDistance, formatDuration } from "../../services/activity-input"

interface ActivityRowProps {
  readonly activity: StravaActivity
}

const startFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" })

// "WeightTraining" reads "Weight Training"; a sport the form does not offer shows as Strava names it.
const sportLabel = (sportType: string) => sportType.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")

const ActivityIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
)

// Name and sport come from Strava: they render as text, never as HTML.
export const ActivityRow = ({ activity }: ActivityRowProps) => (
  <li className="activity">
    <span className="activity-icon">
      <ActivityIcon />
    </span>
    <div className="activity-info">
      <p className="activity-name">{activity.name}</p>
      <p className="activity-meta">
        {sportLabel(activity.sportType)} · {startFormat.format(new Date(activity.startDate))}
      </p>
      <p className="activity-figures">
        {formatDistance(activity.distance)} · {formatDuration(activity.elapsedTime)}
      </p>
    </div>
  </li>
)
