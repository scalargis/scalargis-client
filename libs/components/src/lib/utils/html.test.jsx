import { render } from '@testing-library/react';

import { fillHtmlTemplate, renderHtml } from './html';

const draw = (html) => render(<div>{renderHtml(html)}</div>).container.firstChild;

describe('HTML from layer data', () => {
  it.each([
    '"><img src=x onerror=alert(1)>',
    "' onmouseover='alert(1)",
    '<script>alert(1)</script>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  ])('stays text when a template takes the value %s', (value) => {
    const element = draw(fillHtmlTemplate(`<a title='{name}' href="/docs/{name}">{name}</a>`, { name: value }));
    expect([...element.querySelectorAll('*')].map((node) => node.tagName)).toEqual(['A']);
    expect(element.firstChild.getAttributeNames().sort()).toEqual(['href', 'title']);
    expect(element.textContent).toBe(value);
  });

  it('runs no javascript: address that a value gives to a link', () => {
    const element = draw(fillHtmlTemplate('<a href="{url}">open</a>', { url: 'javascript:alert(1)' }));
    expect(element.querySelector('a').getAttribute('href')).not.toContain('alert');
  });

  it('drops the SVG animation that gives a link a javascript: address', () => {
    const element = draw('<svg><a><animate attributeName="href" values="javascript:alert(1)"></animate><set attributeName="href" to="javascript:alert(1)"></set><text>a</text></a></svg>');
    expect(element.innerHTML).toBe('<svg><a><text>a</text></a></svg>');
  });

  it('drops handlers, frames, and scripts from data that is markup, and keeps its link', () => {
    const element = draw('<a href="https://host.example/a.pdf" target="_blank">a</a><img src="x" onerror="alert(1)"><iframe srcdoc="<script>alert(1)</script>"></iframe><script async src="https://host.example/a.js"></script>');
    expect(document.querySelector('script')).toBeNull();
    expect(element.innerHTML).toBe('<a href="https://host.example/a.pdf" target="_blank">a</a><img src="x">');
  });
});
