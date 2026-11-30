import { useQuery } from "@tanstack/react-query"
import { fetchHealth } from "../services/requests/health"

export const ApiStatus = () => {
  const health = useQuery({ queryKey: ["health"], queryFn: fetchHealth })

  const message = health.isPending ? "API: checking" : health.isError ? "API unreachable" : `API: ${health.data.status}`

  return <p role="status">{message}</p>
}
