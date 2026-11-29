/* eslint-disable @next/next/no-html-link-for-pages -- Vinext's current Link client transition fails in this preview; native in-site links remain functional. */
const items = ['首页', '检索'] as const;

export default function ArchiveHeader({ active }: {
  active: '首页' | '检索';
}) {
  return (
    <header className="archive-header">
      <h1><a href="/A8-Tunnel/">TUNNEL ARCHIVE　隧道档案</a></h1>
      <nav aria-label="一级导航">
        {items.map((item) => {
          const href = item === '首页' ? '/A8-Tunnel/' : '/A8-Tunnel/search';
          const className = item === active ? 'active' : undefined;
          return (
            <a key={item} href={href} className={className} aria-current={item === active ? 'page' : undefined}>
              {item}
            </a>
          );
        })}
      </nav>
    </header>
  );
}
