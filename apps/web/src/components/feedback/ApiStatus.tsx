import { useQuery } from "@tanstack/react-query"
import { fetchHealth } from "../../services/requests/health"

export const ApiStatus = () => {
  const health = useQuery({ queryKey: ["health"], queryFn: fetchHealth })

  const message = health.isPending ? "API: checking" : health.isError ? "API unreachable" : `API: ${health.data.status}`
  const state = health.isPending ? "pending" : health.isError ? "error" : "ok"

  return (
    <p role="status" className="api-status" data-state={state}>
      <span className="api-status-dot" aria-hidden="true" />
      <span>{message}</span>
    </p>
  )
}
