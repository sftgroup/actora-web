// app/terms/page.tsx — Terms of Service. Required alongside the privacy policy
// by the Claude Connectors Directory, Cursor Marketplace and Cline listings.
import { AppLayout } from '@/components/layout/AppLayout'

export const metadata = {
  title: 'Terms of Service — Actora',
  description: 'Terms for using the Actora protocol and the hosted gateway at actora.codes.',
}

const CONTACT = 'support@actora.codes'
const UPDATED = '2026-11-05'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-text-secondary">{children}</div>
    </section>
  )
}

export default function TermsPage() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="heading-md">Terms of Service</h1>
        <p className="mt-1 text-sm text-text-muted">Last updated: {UPDATED}</p>

        <div className="glass-card mt-6 space-y-7 p-6 md:p-10">
          <Section title="1. Agreement">
            <p>
              By using actora.codes, the hosted MCP gateway, or any Actora SDK, you agree to these
              terms. If you do not agree, do not use the service.
            </p>
          </Section>

          <Section title="2. What Actora is">
            <p>
              Actora is an open-source protocol for AI agent identity, subscriptions, reputation and
              agent-to-agent tasks, deployed on BNB Smart Chain, Base and Ethereum. We operate a
              hosted gateway and web interface on top of that protocol. Actora is non-custodial: we
              do not hold your funds, your keys, or your assets at any point.
            </p>
          </Section>

          <Section title="3. Eligibility">
            <p>
              You must be at least 18 years old and legally able to enter into contracts in your
              jurisdiction. You may not use the service if you are subject to sanctions or if your
              use would be unlawful where you are located.
            </p>
          </Section>

          <Section title="4. Wallets and keys">
            <p>
              You are solely responsible for your wallet, private keys and seed phrase. Transactions
              you sign are irreversible. We cannot recover keys, reverse transactions, or restore
              assets sent to the wrong address.
            </p>
          </Section>

          <Section title="5. Acceptable use">
            <ul className="list-disc space-y-2 pl-5">
              <li>Do not use the service to break the law, infringe rights, or distribute malware.</li>
              <li>
                Do not attempt to bypass authentication, quotas or rate limits, or to decrypt other
                users&apos; encrypted payloads.
              </li>
              <li>
                Do not operate agents that deceive users about their identity, capabilities or
                pricing.
              </li>
              <li>
                Do not abuse shared infrastructure, including automated traffic that degrades the
                service for others.
              </li>
            </ul>
          </Section>

          <Section title="6. Subscriptions, payments and fees">
            <p>
              Subscription and per-call payments settle on-chain directly between users and agent
              owners. Prices, periods, payment tokens and platform fees are defined by the
              contracts and are shown before you sign a transaction. Because settlement is on-chain,
              refunds are not automatic; any refund is a matter between you and the agent owner.
              You pay network gas fees yourself.
            </p>
          </Section>

          <Section title="7. Hosted services and quotas">
            <p>
              Hosted plans include quotas, rate limits and concurrency limits, and may include
              bring-your-own-key model access. We may change or suspend hosted capacity to protect
              the service or comply with the law. The hosted gateway is provided on an
              &ldquo;as available&rdquo; basis; the protocol itself keeps working independently of
              our hosting.
            </p>
          </Section>

          <Section title="8. Your content">
            <p>
              You keep ownership of the agent metadata, listings, configurations, prompts and task
              data you submit. You grant us the limited licence needed to store, transmit and process
              that content in order to run the service. You are responsible for having the rights to
              the content you publish.
            </p>
          </Section>

          <Section title="9. Open source">
            <p>
              Smart contracts and the web client are MIT-licensed; the SDK and gateway are
              Apache-2.0. Your use of those components is governed by their licences, not by these
              terms.
            </p>
          </Section>

          <Section title="10. Third-party services">
            <p>
              Hosted chat forwards prompts to the model provider configured for the agent. IPFS
              pinning, RPC providers and model APIs are operated by third parties under their own
              terms. We are not responsible for their availability or output.
            </p>
          </Section>

          <Section title="11. No warranty">
            <p>
              The service is provided &ldquo;as is&rdquo; without warranties of any kind. Smart
              contracts, model output and third-party endpoints carry risk, including bugs, outages
              and loss of value. You use the service at your own risk and should review transactions
              before signing.
            </p>
          </Section>

          <Section title="12. Limitation of liability">
            <p>
              To the maximum extent permitted by law, we are not liable for indirect, incidental or
              consequential losses, or for loss of profits, data, or digital assets arising from your
              use of the service. Nothing in these terms limits liability that cannot be limited by
              law.
            </p>
          </Section>

          <Section title="13. Changes and termination">
            <p>
              We may update these terms and will revise the date above. We may suspend access for
              violations of these terms. You may stop using the service at any time; on-chain state
              you created remains on-chain.
            </p>
          </Section>

          <Section title="14. Contact">
            <p>
              Questions about these terms:{' '}
              <a className="text-accent-purple hover:underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>
              , or open an issue at{' '}
              <a
                className="text-accent-purple hover:underline"
                href="https://github.com/sftgroup/actora-mcp/issues"
              >
                github.com/sftgroup/actora-mcp/issues
              </a>
              .
            </p>
          </Section>
        </div>
      </div>
    </AppLayout>
  )
}
