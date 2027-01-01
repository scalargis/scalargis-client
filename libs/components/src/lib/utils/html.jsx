import escape from 'lodash/escape';
import parse from 'html-react-parser';

/** Fills the {field} placeholders of an HTML template with the escaped values of data, where {{ and }} are literal braces. */
export const fillHtmlTemplate = (template, data) =>
  String(template).replace(/\{\{|\}\}|\{([^{}]+)\}/g, (match, field) => (field ? escape(data[field] || '') : match[0]));

const DROPPED_TAGS = new Set(['base', 'embed', 'iframe', 'link', 'meta', 'object', 'script']);

/** Draws an HTML string as React nodes, where no event handler, frame, or script passes. */
export const renderHtml = (html) =>
  parse(String(html ?? ''), { replace: (node) => (DROPPED_TAGS.has(node.name) ? <></> : undefined) });
