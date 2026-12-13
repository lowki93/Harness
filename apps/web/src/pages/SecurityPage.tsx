import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { followLink, navigate } from "../services/router"

export const SecurityPage = () => (
  <section className="page">
    <PageBar title="Sign-in & security" href="/settings" onBack={followLink("/settings")} />
    <Button variant="secondary" onClick={() => navigate("/account/email")}>
      Change email
    </Button>
    <Button variant="secondary" onClick={() => navigate("/account/password")}>
      Change password
    </Button>
    <Button variant="secondary" onClick={() => navigate("/account/devices")}>
      Devices
    </Button>
    <div className="page-danger">
      <Button variant="danger" onClick={() => navigate("/account/delete")}>
        Delete account
      </Button>
    </div>
  </section>
)
