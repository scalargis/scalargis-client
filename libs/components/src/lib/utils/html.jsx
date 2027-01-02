import escape from 'lodash/escape';
import parse, { domToReact } from 'html-react-parser';

/** Fills the {field} placeholders of an HTML template with the escaped values of data, where {{ and }} are literal braces. */
export const fillHtmlTemplate = (template, data) =>
  String(template).replace(/\{\{|\}\}|\{([^{}]+)\}/g, (match, field) => (field ? escape(data[field] || '') : match[0]));

const DROPPED_TAGS = new Set(['animate', 'base', 'embed', 'iframe', 'link', 'meta', 'object', 'script', 'set']);
const TAG_NAME = /^[a-z][a-z0-9-]*$/i;

const options = {
  replace: (node) => {
    if (DROPPED_TAGS.has(node.name)) return <></>;
    if (node.type === 'tag' && !TAG_NAME.test(node.name)) return <>{domToReact(node.children, options)}</>;
    return undefined;
  },
};

/** Draws an HTML string as React nodes, where no event handler, frame, or script passes. */
export const renderHtml = (html) => parse(String(html ?? ''), options);
