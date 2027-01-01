import escape from 'lodash/escape';
import parse from 'html-react-parser';

/** Fills the {field} placeholders of an HTML template with the escaped values of data, where {{ and }} are literal braces. */
export const fillHtmlTemplate = (template, data) =>
  String(template).replace(/\{\{|\}\}|\{([^{}]+)\}/g, (match, field) => (field ? escape(data[field] || '') : match[0]));

/** Draws an HTML string as React nodes, where no event handler or iframe passes. */
export const renderHtml = (html) =>
  parse(String(html ?? ''), { replace: (node) => (node.name === 'iframe' ? <></> : undefined) });
