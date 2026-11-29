// app/docs/mcp/page.tsx — Live MCP server documentation
// Server component renders the repo's mcp/README.md on every request, so the
// public quickstart always matches the deployed gateway. Same marked pipeline
// as /docs/sdk (CJS marked + table-wrap, avoids the react-markdown ESM graph).
import fs from 'fs'
import path from 'path'
import Link from 'next/link'
import { marked } from 'marked'
import { AppLayout } from '@/components/layout/AppLayout'
import { DocToc, DocTocItem } from '@/components/docs/DocToc'
import en from '@/lib/i18n/en.json'

// Re-read the README on every request so users always see the latest content
export const dynamic = 'force-dynamic'

export default function McpDocsPage() {
  const readmePath = path.join(process.cwd(), '..', 'mcp', 'README.md')
  let content = ''
  try {
    content = fs.readFileSync(readmePath, 'utf8')
  } catch {
    content = en.docsMcp.readmeNotFound
  }
  // README 首行的一级标题与页面标题重复，去掉后改为标题旁的包名/版本徽章
  content = content.replace(/^\uFEFF/, '')
  const firstHeading = content.match(/^#\s+(.+?)\s*\n/)
  const docBadge = firstHeading?.[1]?.trim()
  if (firstHeading) content = content.slice(firstHeading[0].length)

  const toc: DocTocItem[] = []
  const renderer = new marked.Renderer()
  renderer.heading = (text, level, raw, slugger) => {
    const id = slugger.slug(raw)
    if (level === 2 || level === 3) {
      toc.push({ id, text: text.replace(/<[^>]*>/g, ''), level })
    }
    return `<h${level} id="${id}">${text}</h${level}>`
  }

  // First-party content, safe to render as trusted HTML.
  const html = (marked.parse(content, { renderer }) as string)
    .replace(/<table>/g, '<div class="table-wrap"><table>')
    .replace(/<\/table>/g, '</table></div>')

  return (
    <AppLayout>
      <div className="py-8 px-4 sm:px-6">
        <div className="flex gap-10">
          <article className="min-w-0 flex-1">
            <div className="mb-6">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="heading-md">{en.docsMcp.title}</h1>
                {docBadge && (
                  <span className="text-xs font-medium px-2 py-1 rounded-md bg-white/5 border border-white/10 text-text-muted">
                    {docBadge}
                  </span>
                )}
              </div>
              <p className="body text-text-secondary mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span>{en.docsMcp.renderedLiveFrom}</span>
                <code className="text-[13px] bg-bg-card px-1.5 py-0.5 rounded">mcp/README.md</code>
                <span>{en.docsMcp.alwaysReflects}</span>
                <a href="https://registry.modelcontextprotocol.io" className="text-accent-purple hover:underline" target="_blank" rel="noreferrer">
                  {en.docsMcp.registry}
                </a>
              </p>
              <nav className="mt-4 flex gap-2 text-sm">
                <Link href="/docs/sdk" className="px-3 py-1.5 rounded-lg border border-white/10 text-text-secondary hover:text-text-primary">
                  {en.docsTabs.sdk}
                </Link>
                <span className="px-3 py-1.5 rounded-lg bg-accent-purple/15 text-accent-purple">{en.docsTabs.mcp}</span>
              </nav>
            </div>
            <div className="glass-card p-5 sm:p-7 lg:p-8">
              <div className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </article>

          <aside className="hidden w-60 shrink-0 xl:block">
            <DocToc items={toc} />
          </aside>
        </div>
      </div>
    </AppLayout>
  )
}
