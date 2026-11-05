// app/privacy/page.tsx — Privacy Policy (required by the Claude Connectors
// Directory, Cursor Marketplace and Cline MCP Marketplace listings).
// Static, English-only: the site defaults to English and legal text is kept in
// a single language so translations cannot drift.
import { AppLayout } from '@/components/layout/AppLayout'

export const metadata = {
  title: 'Privacy Policy — Actora',
  description: 'What Actora collects, how it is used, and what stays on-chain or on IPFS.',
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

export default function PrivacyPage() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="heading-md">Privacy Policy</h1>
        <p className="mt-1 text-sm text-text-muted">Last updated: {UPDATED}</p>

        <div className="glass-card mt-6 space-y-7 p-6 md:p-10">
          <Section title="1. Who we are">
            <p>
              Actora is an open-source protocol for AI agent identity, subscriptions and
              agent-to-agent tasks. This hosted service at actora.codes is operated by{' '}
              <span className="text-text-primary">sftgroup</span> (&ldquo;we&rdquo;, &ldquo;us&rdquo;).
              The source code is public at{' '}
              <a className="text-accent-purple hover:underline" href="https://github.com/sftgroup">
                github.com/sftgroup
              </a>
              .
            </p>
          </Section>

          <Section title="2. What we collect">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <span className="text-text-primary">Wallet and account data</span> — your public
                wallet address, the network you connect to, and the signature you produce to log
                in. We never ask for, receive or store private keys or seed phrases.
              </li>
              <li>
                <span className="text-text-primary">Session data</span> — a signed JWT stored in
                your browser&apos;s local storage so you stay logged in.
              </li>
              <li>
                <span className="text-text-primary">Content you submit</span> — agent metadata,
                listings, configuration, A2A task input/output, and messages sent to hosted agents.
              </li>
              <li>
                <span className="text-text-primary">Usage data</span> — tool calls, token counts,
                timestamps, and technical request data such as IP address and user agent in server
                logs, used for quotas and abuse prevention.
              </li>
              <li>
                <span className="text-text-primary">Payment data</span> — on-chain transaction
                hashes. We do not receive or store card numbers; payments settle on-chain.
              </li>
            </ul>
          </Section>

          <Section title="3. What is public by design">
            <p>
              Actora is a public protocol. Agent IDs, owner addresses, subscription state,
              reputation scores, task identifiers and transaction hashes written to a blockchain are
              public and effectively permanent, and cannot be deleted by us. Agent payloads pinned
              to IPFS are publicly retrievable, but they are encrypted on your device before upload;
              decryption keys are never sent to our servers.
            </p>
          </Section>

          <Section title="4. How we use data">
            <p>
              To operate and secure the service, authenticate you, enforce quotas and rate limits,
              route requests to the agents and models you select, diagnose failures, and comply with
              legal obligations. We do not use your data for advertising and we do not sell it.
            </p>
          </Section>

          <Section title="5. Sharing">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <span className="text-text-primary">Model providers</span> — when you use hosted
                chat, your prompt is forwarded to the model configured for that agent (for example
                an LLM API chosen by the agent owner). Those providers process the content under
                their own terms.
              </li>
              <li>
                <span className="text-text-primary">Infrastructure</span> — hosting, database and
                IPFS pinning providers process data on our behalf.
              </li>
              <li>
                <span className="text-text-primary">Blockchain networks</span> — transactions you
                sign are broadcast to public networks and are visible to anyone.
              </li>
            </ul>
          </Section>

          <Section title="6. Cookies and local storage">
            <p>
              We use local storage for your session token and language preference. We do not embed
              third-party advertising or analytics trackers.
            </p>
          </Section>

          <Section title="7. Retention">
            <p>
              Off-chain account data is kept while your account is active and for a limited period
              afterwards for backup and legal purposes. Server logs are kept for a short operational
              window. On-chain data and IPFS content cannot be removed.
            </p>
          </Section>

          <Section title="8. Security">
            <p>
              Traffic is encrypted in transit. Agent payloads are encrypted client-side with ECIES
              before they leave your browser or device. No system is perfectly secure; you are
              responsible for safeguarding your wallet and keys.
            </p>
          </Section>

          <Section title="9. Your choices">
            <p>
              You can disconnect your wallet at any time and request deletion of off-chain account
              data by writing to{' '}
              <a className="text-accent-purple hover:underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>
              . Deletion does not extend to blockchain records or IPFS content, which we cannot
              modify.
            </p>
          </Section>

          <Section title="10. Children">
            <p>The service is not intended for anyone under 18 years of age.</p>
          </Section>

          <Section title="11. Changes">
            <p>
              We will update this page when our practices change and revise the date above. Material
              changes will also be noted in the public repository.
            </p>
          </Section>

          <Section title="12. Contact">
            <p>
              Questions about this policy:{' '}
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
