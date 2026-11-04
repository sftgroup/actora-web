// app/docs/sdk/page.tsx — Live SDK documentation
// Server component renders the repo's sdk/README.md on every request, so the
// docs site always reflects the latest published SDK version. Markdown is
// converted server-side with marked (CJS — avoids the react-markdown ESM
// dependency graph that crashes the Next webpack build on Node 20).
import fs from 'fs'
import path from 'path'
import Link from 'next/link'
import { marked } from 'marked'
import { AppLayout } from '@/components/layout/AppLayout'
import { DocToc, DocTocItem } from '@/components/docs/DocToc'
import i18n from '@/lib/i18n'

// Re-read the README on every request so users always see the latest content
export const dynamic = 'force-dynamic'

export default function SdkDocsPage() {
  const readmePath = path.join(process.cwd(), '..', 'sdk', 'README.md')
  let content = ''
  try {
    content = fs.readFileSync(readmePath, 'utf8')
  } catch {
    content = i18n.t('docsSdk.readmeNotFound')
  }

  // Build a table of contents (h2/h3) and inject stable anchor ids into the
  // headings while rendering, using the same Slugger marked would use so the
  // TOC links always match the emitted ids.
  const toc: DocTocItem[] = []
  const renderer = new marked.Renderer()
  renderer.heading = (text, level, raw, slugger) => {
    const id = slugger.slug(raw)
    if (level === 2 || level === 3) {
      toc.push({ id, text: text.replace(/<[^>]*>/g, ''), level })
    }
    return `<h${level} id="${id}">${text}</h${level}>`
  }

  // The README is first-party content, safe to render as trusted HTML.
  // 表格包一层横向滚动容器：表头含 42 字符地址且 nowrap，intrinsic 宽度会超出
  // 正文列并压到右侧目录上；交给容器滚动裁剪，避免溢出到 TOC。
  const html = (marked.parse(content, { renderer }) as string)
    .replace(/<table>/g, '<div class="table-wrap"><table>')
    .replace(/<\/table>/g, '</table></div>')

  return (
    <AppLayout>
      <div className="py-8 px-4 sm:px-6">
        <div className="flex gap-10">
          <article className="min-w-0 flex-1">
            <div className="mb-6">
              <h1 className="heading-md">{i18n.t('docsSdk.title')}</h1>
              <p className="body text-text-secondary mt-1">
                {i18n.t('docsSdk.renderedLiveFrom')} <code className="text-[13px] bg-bg-card px-1.5 py-0.5 rounded">sdk/README.md</code> {i18n.t('docsSdk.alwaysReflects')} {i18n.t('docsSdk.fullSource')}{' '}
                <a href="https://github.com/sftgroup/Agentx/tree/main/sdk" className="text-accent-purple hover:underline" target="_blank" rel="noreferrer">{i18n.t('docsSdk.github')}</a>
              </p>
              <nav className="mt-4 flex gap-2 text-sm">
                <span className="px-3 py-1.5 rounded-lg bg-accent-purple/15 text-accent-purple">{i18n.t('docsTabs.sdk')}</span>
                <Link href="/docs/mcp" className="px-3 py-1.5 rounded-lg border border-white/10 text-text-secondary hover:text-text-primary">
                  {i18n.t('docsTabs.mcp')}
                </Link>
              </nav>
            </div>
            <div className="glass-card p-6 md:p-10">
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
