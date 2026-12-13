import { useEffect, useState } from "react"
import { codeLinkChannelName, type CodeLinkMessage, parseLink } from "../services/link"
import { codeLinkFallbackMessage, codeSentToOtherTabMessage } from "../services/messages"
import { navigate } from "../services/router"
import { useSession } from "../services/session"

const ackWaitMs = 500

// The page the email link opens (D23): it hands the code to the Harness tab that asked for it and says so.
// With no answer within 500 ms, or a link it cannot read, it lands where the user goes without a pending flow (D9).
export const CodeLinkPage = () => {
  const { email, showNotice } = useSession()
  const signedIn = email !== undefined
  // Read once, before the hash is cleared below.
  const [link] = useState(() => parseLink(window.location))
  const [sent, setSent] = useState(false)

  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname)
    const fallBack = () => {
      showNotice(codeLinkFallbackMessage)
      navigate(signedIn ? "/settings" : "/login", { replace: true })
    }
    if (!link) {
      fallBack()
      return
    }
    if (typeof BroadcastChannel === "undefined") {
      fallBack()
      return
    }
    const channel = new BroadcastChannel(codeLinkChannelName)
    const timer = setTimeout(fallBack, ackWaitMs)
    channel.onmessage = (event: MessageEvent) => {
      if ((event.data as Partial<CodeLinkMessage> | null)?.type !== "ack") return
      clearTimeout(timer)
      setSent(true)
    }
    const message: CodeLinkMessage = { type: "link", link }
    channel.postMessage(message)
    return () => {
      clearTimeout(timer)
      channel.close()
    }
  }, [link, signedIn, showNotice])

  return (
    <section className="page">
      <h1 className="page-title">Harness</h1>
      <p className="page-lead" role="status">
        {sent ? codeSentToOtherTabMessage : null}
      </p>
    </section>
  )
}
