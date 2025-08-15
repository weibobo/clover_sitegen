export interface Meta {
  title: string;
  description?: string | undefined;
  openGraph?: OpenGraph;
  alternates?: Alternates;
}
export interface Template extends Omit<Meta, "title"> {
  titleTemplate?: (title: string) => string,
}
export interface OpenGraph {
  title?: string;
  description?: string | undefined;
  type: string;
  url: string;
}
export interface Alternates {
  canonical: string;
  types: { [mime: string]: AlternateType };
}
export interface AlternateType {
  url: string;
  title: string;
}
export function renderMeta({ title }: Meta): string {
  return `<title>${esc(title)}</title><link rel="icon" type="image/x-icon" href="/favicon.ico">`;
}
import { escapeHtmlContent as esc } from "#engine/render";
