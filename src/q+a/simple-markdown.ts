// @ts-nocheck
// # Simple-Markdown Core
//
// This is a fork of Khan-academy's Simple-Markdown[1], initially forked in 2022
// to add Svelte support[2], and used for paper clover's q+a markdown flavor.
//
// 1: https://github.com/Khan/perseus/tree/main/packages/simple-markdown/src
// 2: https://github.com/paperclover/svelte-simple-markdown
export type Rules = Record<string, ParserRule>;
export interface ParserRule {
  name: string;
  match: MatchFunction;
  parse: ParseFunction;
  quality?: QualityFunction;
}

export class RuleList extends Array<ParserRule> {
  constructor(input?: ArrayLike<ParserRule>) {
    super();
    if (input) {
      this.push(...Array.from(input));
    }
  }

  insertBefore(rule: string, newRule: ParserRule): void {
    const index = this.findIndex((r) => r.name === rule);
    if (index === -1) {
      throw new Error(`Rule ${rule} not found`);
    }
    this.splice(index, 0, newRule);
  }

  insertAfter(rule: string, newRule: ParserRule): void {
    const index = this.findIndex((r) => r.name === rule);
    if (index === -1) {
      throw new Error(`Rule ${rule} not found`);
    }
    this.splice(index + 1, 0, newRule);
  }

  toRuleObject(): Record<string, ParserRule> {
    const result: Record<string, ParserRule> = {};
    this.forEach((rule) => {
      result[rule.name] = rule;
    });
    return result;
  }

  add(rule: ParserRule): void {
    this.push(rule);
  }

  get(rule: string): ParserRule | undefined {
    return this.find((r) => r.name === rule);
  }

  remove(rule: string): void {
    const index = this.findIndex((r) => r.name === rule);
    if (index === -1) {
      throw new Error(`Rule ${rule} not found`);
    }
    this.splice(index, 1);
  }

  clone() {
    return new RuleList(this);
  }
}

/**
 * Creates a parser for a given set of rules, with the precedence
 * specified as a list of rules.
 *
 * @param rules
 *     an object containing
 *     rule type -> {match, order, parse} objects
 *     (lower order is higher precedence)
 * @param [defaultState]
 *
 * @returns
 *     The resulting parse function, with the following parameters:
 *     @source: the input source string to be parsed
 *     @state: an optional object to be threaded through parse
 *         calls. Allows clients to add stateful operations to
 *         parsing, such as keeping track of how many levels deep
 *         some nesting is. For an example use-case, see passage-ref
 *         parsing in src/widgets/passage/passage-markdown.jsx
 */
export function createParser(
  ruleListInput: RuleList,
  defaultState: Partial<ParserState> = {},
) {
  let rules = ruleListInput.toRuleObject();
  let ruleList = Object.keys(rules);

  let latestState: ParserState;

  let nestedParse = function (source: string, state?: ParserState) {
    let result: ASTNode[] = [];
    state = state || latestState;
    latestState = state;

    while (source) {
      // store the best match, it's rule, and quality:
      let ruleType = null;
      let rule = null;
      let capture = null;
      let quality = NaN; // loop control variables:

      let i = 0;
      let currRuleType = ruleList[0];

      let currRule = rules[currRuleType];

      do {
        let currCapture = currRule.match(source, state);

        if (currCapture) {
          let currQuality = currRule.quality
            ? currRule.quality(currCapture, state)
            : 0;

          // This should always be true the first time because
          // the initial quality is NaN (that's why there's the
          // condition negation).
          if (!(currQuality <= quality)) {
            ruleType = currRuleType;
            rule = currRule;
            capture = currCapture;
            quality = currQuality;
          }
        }

        // Move on to the next item.
        // Note that this makes `currRule` be the next item
        i++;
        currRuleType = ruleList[i];
        currRule = rules[currRuleType];
      } while (
        // keep looping while we're still within the ruleList
        currRule &&
        // if we don't have a match yet, continue
        (!capture ||
          // or if we have a match, but the next rule is
          // at the same order, and has a quality measurement
          // functions, then this rule must have a quality
          // measurement function (since they are sorted before
          // those without), and we need to check if there is
          // a better quality match
          currRule.quality)
      );

      if (!rule || !capture || !ruleType) {
        throw new Error(
          "Could not find a matching rule for the below " +
            "content. The rule with highest `order` should " +
            "always match content provided to it. Check " +
            "the definition of `match` for '" +
            ruleList[ruleList.length - 1] +
            "'. It seems to not match the following source:\n" +
            source,
        );
      }

      if (capture.index) {
        // If present and non-zero, i.e. a non-^ regexp result:
        throw new Error(
          "`match` must return a capture starting at index 0 " +
            "(the current parse index). Did you forget a ^ at the " +
            "start of the RegExp?",
        );
      }

      let parsed = rule.parse(capture, nestedParse, state);

      // We maintain the same object here so that rules can
      // store references to the objects they return and
      // modify them later. (oops sorry! but this adds a lot
      // of power--see reflinks.)

      // We also let rules override the default type of
      // their parsed node if they would like to, so that
      // there can be a single output function for all links,
      // even if there are several rules to parse them.
      if (!parsed.type) {
        parsed.type = ruleType;
      }

      // Collapse text nodes
      if (
        parsed.type === "text" && result[result.length - 1]?.type === "text"
      ) {
        result[result.length - 1].content += parsed.content;
      } else {
        result.push(parsed as ASTNode);
      }

      state.prevCapture = capture;
      source = source.substring(state.prevCapture[0].length);
    }

    return result;
  };

  let outerParse = function (
    source: string,
    state: ParserState = { inline: false },
  ) {
    latestState = populateInitialState(state, defaultState);

    if (!latestState.inline && !latestState.disableAutoBlockNewlines) {
      source = source + "\n\n";
    }

    // We store the previous capture so that match functions can
    // use some limited amount of lookbehind. Lists use this to
    // ensure they don't match arbitrary '- ' or '* ' in inline
    // text (see the list rule for more information). This stores
    // the full regex capture object, if there is one.
    latestState.prevCapture = undefined;
    return nestedParse(preprocess(source), latestState);
  };

  return outerParse;
}

type Multiple<T> = T | T[];
type Nullable<T> = T | null | undefined;

export type MatchFunction = (
  source: string,
  state: ParserState,
) => Nullable<RegExpMatchArray>;

export type Parser = (source: string, state?: ParserState) => ASTNode[];

export type ParseFunction = (
  source: RegExpMatchArray,
  nestedParse: Parser,
  state: ParserState,
) => TypeOptionalASTNode;

export type QualityFunction = (
  capture: RegExpMatchArray,
  state: ParserState,
) => number;

export interface ParserState {
  inline: boolean;
  prevCapture?: RegExpMatchArray;
  [key: string]: any;
}

export interface ASTNode {
  type: string;
  content?: ASTNode[] | string;
  [key: string]: any;
}

export type TypeOptionalASTNode = Omit<ASTNode, "type"> & { type?: string };

export interface RefNode {
  type: string;
  content?: Multiple<ASTNode>;
  target?: string;
  title?: string;
  alt?: string;
}

/** Creates a match function for an inline scoped element from a regex */
export function inlineRegex(regex: RegExp): MatchFunction {
  return (source, state) => {
    if (state.inline) {
      return regex.exec(source);
    } else {
      return null;
    }
  };
}

/** Creates a match function for a block scoped element from a regex */
export function blockRegex(regex: RegExp): MatchFunction {
  return (source, state) => {
    if (state.inline) {
      return null;
    } else {
      return regex.exec(source);
    }
  };
}

/** Creates a match function from a regex, ignoring block/inline scope */
export function anyScopeRegex(regex: RegExp): MatchFunction {
  return (source) => {
    return regex.exec(source);
  };
}

const UNESCAPE_URL_R = /\\([^0-9A-Za-z\s])/g;
export function unescapeUrl(rawUrlString: string) {
  return rawUrlString.replace(UNESCAPE_URL_R, "$1");
}

/**
 * Parse some content with the parser `parse`, with state.inline
 * set to true. Useful for block elements; not generally necessary
 * to be used by inline elements (where state.inline is already true.
 */
export function parseInline(
  parse: Parser,
  content: string,
  state: ParserState,
) {
  const isCurrentlyInline = state.inline || false;
  state.inline = true;
  const result = parse(content, state);
  state.inline = isCurrentlyInline;
  return result;
}

export function parseBlock(parse: Parser, content: string, state: ParserState) {
  const isCurrentlyInline = state.inline || false;
  state.inline = false;
  const result = parse(content + "\n\n", state);
  state.inline = isCurrentlyInline;
  return result;
}

export function parseCaptureInline(
  capture: RegExpMatchArray,
  parse: Parser,
  state: ParserState,
) {
  return {
    content: parseInline(parse, capture[1], state),
  };
}

export function ignoreCapture() {
  return {};
}

export function sanitizeUrl(url?: string) {
  if (url == null) {
    return null;
  }
  try {
    const prot = new URL(url, "https://localhost").protocol;
    if (
      prot.indexOf("javascript:") === 0 ||
      prot.indexOf("vbscript:") === 0 ||
      prot.indexOf("data:") === 0
    ) {
      return null;
    }
  } catch (e) {
    // invalid URLs should throw a TypeError
    // see for instance: `new URL("");`
    return null;
  }
  return url;
}

const CR_NEWLINE_R = /\r\n?/g;
const TAB_R = /\t/g;
const FORMFEED_R = /\f/g;

/**
 * Turn various whitespace into easy-to-process whitespace
 */
function preprocess(source: string) {
  return source.replace(CR_NEWLINE_R, "\n").replace(FORMFEED_R, "").replace(
    TAB_R,
    "    ",
  );
}

function populateInitialState(
  givenState: Partial<ParserState>,
  defaultState: Partial<ParserState>,
) {
  let state = givenState || {};

  for (let prop in defaultState) {
    if (Object.prototype.hasOwnProperty.call(defaultState, prop)) {
      state[prop] = defaultState[prop];
    }
  }

  return state as ParserState;
}

// recognize a `*` `-`, `+`, `1.`, `2.`... list bullet
const LIST_BULLET = "(?:[*+-]|\\d+\\.)";

// recognize the start of a list item:
// leading space plus a bullet plus a space (`   * `)
const LIST_ITEM_PREFIX = "( *)(" + LIST_BULLET + ") +";
const LIST_ITEM_PREFIX_R = new RegExp("^" + LIST_ITEM_PREFIX);

// recognize an individual list item:
//  * hi
//    this is part of the same item
//
//    as is this, which is a new paragraph in the same item
//
//  * but this is not part of the same item
const LIST_ITEM_R = new RegExp(
  LIST_ITEM_PREFIX + "[^\\n]*(?:\\n" + "(?!\\1" + LIST_BULLET +
    " )[^\\n]*)*(\n|$)",
  "gm",
);
const BLOCK_END_R = /\n{2,}$/;
const INLINE_CODE_ESCAPE_BACKTICKS_R = /^ (?= *`)|(` *) $/g;

// recognize the end of a paragraph block inside a list item:
// two or more newlines at end end of the item
const LIST_BLOCK_END_R = BLOCK_END_R;
const LIST_ITEM_END_R = / *\n+$/;

// check whether a list item has paragraphs: if it does,
// we leave the newlines at the end
const LIST_R = new RegExp(
  "^( *)(" +
    LIST_BULLET +
    ") " +
    "[\\s\\S]+?(?:\n{2,}(?! )" +
    "(?!\\1" +
    LIST_BULLET +
    " )\\n*" +
    // the \\s*$ here is so that we can parse the inside of nested
    // lists, where our content might end before we receive two `\n`s
    "|\\s*\n*$)",
);
const LIST_LOOKBEHIND_R = /(?:^|\n)( *)$/;

const TABLES = (function () {
  const TABLE_ROW_SEPARATOR_TRIM = /^ *\| *| *\| *$/g;
  const TABLE_CELL_END_TRIM = / *$/;
  const TABLE_RIGHT_ALIGN = /^ *-+: *$/;
  const TABLE_CENTER_ALIGN = /^ *:-+: *$/;
  const TABLE_LEFT_ALIGN = /^ *:-+ *$/; // TODO: This needs a real type

  const parseTableAlignCapture = (alignCapture: string) => {
    if (TABLE_RIGHT_ALIGN.test(alignCapture)) {
      return "right";
    } else if (TABLE_CENTER_ALIGN.test(alignCapture)) {
      return "center";
    } else if (TABLE_LEFT_ALIGN.test(alignCapture)) {
      return "left";
    } else {
      return null;
    }
  };

  const parseTableAlign = (source: string, trimEndSeparators: boolean) => {
    if (trimEndSeparators) {
      source = source.replace(TABLE_ROW_SEPARATOR_TRIM, "");
    }

    const alignText = source.trim().split("|");
    return alignText.map(parseTableAlignCapture);
  };

  const parseTableRow = (
    source: string,
    parse: Parser,
    state: ParserState,
    trimEndSeparators: boolean,
  ) => {
    const prevInTable = state.inTable;
    state.inTable = true;
    const tableRow = parse(source.trim(), state);
    state.inTable = prevInTable;
    const cells: ASTNode[][] = [[]];
    tableRow.forEach(function (node, i) {
      if (node.type === "tableSeparator") {
        // Filter out empty table separators at the start/end:
        if (!trimEndSeparators || (i !== 0 && i !== tableRow.length - 1)) {
          // Split the current row:
          cells.push([]);
        }
      } else {
        if (
          typeof node.content === "string" &&
          (tableRow[i + 1] == null || tableRow[i + 1].type === "tableSeparator")
        ) {
          node.content = node.content.replace(TABLE_CELL_END_TRIM, "");
        }

        cells[cells.length - 1].push(node);
      }
    });
    return cells;
  };

  /**
   * @param {string} source
   * @param {SimpleMarkdown.Parser} parse
   * @param {SimpleMarkdown.State} state
   * @param {boolean} trimEndSeparators
   * @returns {SimpleMarkdown.ASTNode[][]}
   */
  const parseTableCells = function (
    source: string,
    parse: Parser,
    state: ParserState,
    trimEndSeparators: boolean,
  ) {
    const rowsText = source.trim().split("\n");
    return rowsText.map(function (rowText) {
      return parseTableRow(rowText, parse, state, trimEndSeparators);
    });
  };

  /**
   * @param {boolean} trimEndSeparators
   * @returns {SimpleMarkdown.SingleNodeParseFunction}
   */
  const parseTable = function (trimEndSeparators: boolean) {
    return function (
      capture: RegExpMatchArray,
      parse: Parser,
      state: ParserState,
    ) {
      state.inline = true;
      const header = parseTableRow(capture[1], parse, state, trimEndSeparators);
      const align = parseTableAlign(capture[2], trimEndSeparators);
      const cells = parseTableCells(
        capture[3],
        parse,
        state,
        trimEndSeparators,
      );
      state.inline = false;
      return {
        type: "table",
        header: header,
        align: align,
        cells: cells,
      };
    };
  };

  return {
    parseTable: parseTable(true),
    parseNpTable: parseTable(false),
    TABLE_REGEX: /^ *(\|.+)\n *\|( *[-:]+[-| :]*)\n((?: *\|.*(?:\n|$))*)\n*/,
    NPTABLE_REGEX:
      /^ *(\S.*\|.*)\n *([-:]+ *\|[-| :]*)\n((?:.*\|.*(?:\n|$))*)\n*/,
  };
})();

const LINK_INSIDE = "(?:\\[[^\\]]*\\]|[^\\[\\]]|\\](?=[^\\[]*\\]))*";
const LINK_HREF_AND_TITLE =
  "\\s*<?((?:\\([^)]*\\)|[^\\s\\\\]|\\\\.)*?)>?(?:\\s+['\"]([\\s\\S]*?)['\"])?\\s*";
const AUTOLINK_MAILTO_CHECK_R = /mailto:/i;

function parseRef(
  capture: RegExpMatchArray,
  state: ParserState,
  refNode: RefNode,
) {
  const ref = (capture[2] || capture[1]).replace(/\s+/g, " ").toLowerCase();

  // We store information about previously seen defs on
  // state._defs (_ to deconflict with client-defined
  // state). If the def for this reflink/refimage has
  // already been seen, we can use its target/source
  // and title here:
  if (state._defs && state._defs[ref]) {
    const def = state._defs[ref];

    // `refNode` can be a link or an image. Both use
    // target and title properties.
    refNode.target = def.target;
    refNode.title = def.title;
  }

  // In case we haven't seen our def yet (or if someone
  // overwrites that def later on), we add this node
  // to the list of ref nodes for that def. Then, when
  // we find the def, we can modify this link/image AST
  // node :).
  // I'm sorry.
  state._refs = state._refs || {};
  state._refs[ref] = state._refs[ref] || [];

  state._refs[ref].push(refNode);

  return refNode;
}

export const defaultRules = new RuleList();
{
  defaultRules.add({
    name: "heading",
    match: blockRegex(/^ *(#{1,6})([^\n]+?)#* *(?:\n *)+\n/),
    parse: function (capture, parse, state) {
      return {
        level: capture[1].length,
        content: parseInline(parse, capture[2].trim(), state),
      };
    },
  });

  defaultRules.add({
    name: "nptable",
    match: blockRegex(TABLES.NPTABLE_REGEX),
    parse: TABLES.parseNpTable,
  });

  defaultRules.add({
    name: "lheading",
    match: blockRegex(/^([^\n]+)\n *(=|-){3,} *(?:\n *)+\n/),
    parse(capture, parse, state) {
      return {
        type: "heading",
        level: capture[2] === "=" ? 1 : 2,
        content: parseInline(parse, capture[1], state),
      };
    },
  });

  defaultRules.add({
    name: "hr",
    match: blockRegex(/^( *[-*_]){3,} *(?:\n *)+\n/),
    parse: ignoreCapture,
  });

  defaultRules.add({
    name: "codeBlock",
    match: blockRegex(/^(?: {4}[^\n]+\n*)+(?:\n *)+\n/),
    parse(capture) {
      const content = capture[0].replace(/^ {4}/gm, "").replace(/\n+$/, "");
      return {
        lang: undefined,
        content: content,
      };
    },
  });

  defaultRules.add({
    name: "fence",
    match: blockRegex(
      /^ *(`{3,}|~{3,}) *(?:(\S+) *)?\n([\s\S]+?)\n?\1 *(?:\n *)+\n/,
    ),
    parse(capture) {
      return {
        type: "codeBlock",
        lang: capture[2] || undefined,
        content: capture[3],
      };
    },
  });

  defaultRules.add({
    name: "blockQuote",
    match: blockRegex(/^( *>[^\n]+(\n[^\n]+)*\n*)+\n{2,}/),
    parse(capture, parse, state) {
      const content = capture[0].replace(/^ *> ?/gm, "");
      return {
        content: parse(content, state),
      };
    },
  });

  defaultRules.add({
    name: "list",

    match(source, state) {
      // We only want to break into a list if we are at the start of a
      // line. This is to avoid parsing "hi * there" with "* there"
      // becoming a part of a list.
      // You might wonder, "but that's inline, so of course it wouldn't
      // start a list?". You would be correct! Except that some of our
      // lists can be inline, because they might be inside another list,
      // in which case we can parse with inline scope, but need to allow
      // nested lists inside this inline scope.
      const prevCaptureStr = state.prevCapture == null
        ? ""
        : state.prevCapture[0];
      const isStartOfLineCapture = LIST_LOOKBEHIND_R.exec(prevCaptureStr);
      const isListBlock = state._list || !state.inline;

      if (isStartOfLineCapture && isListBlock) {
        source = isStartOfLineCapture[1] + source;
        return LIST_R.exec(source);
      } else {
        return null;
      }
    },
    parse(capture, parse, state) {
      const bullet = capture[2];
      const ordered = bullet.length > 1;
      const start = ordered ? +bullet : undefined;
      // We know this will match here, because of how the regexes are defined
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const items = capture[0].replace(LIST_BLOCK_END_R, "\n").match(
        LIST_ITEM_R,
      )!;

      let lastItemWasAParagraph = false;
      const itemContent = items.map(function (item, i) {
        // We need to see how far indented this item is:
        const prefixCapture = LIST_ITEM_PREFIX_R.exec(item);
        const space = prefixCapture ? prefixCapture[0].length : 0; // And then we construct a regex to "unindent" the subsequent
        // lines of the items by that amount:

        const spaceRegex = new RegExp("^ {1," + space + "}", "gm"); // Before processing the item, we need a couple things

        const content = item // remove indents on trailing lines:
          .replace(spaceRegex, "") // remove the bullet:
          .replace(LIST_ITEM_PREFIX_R, ""); // I'm not sur4 why this is necessary again?
        // Handling "loose" lists, like:
        //
        //  * this is wrapped in a paragraph
        //
        //  * as is this
        //
        //  * as is this

        const isLastItem = i === items.length - 1;
        const containsBlocks = content.indexOf("\n\n") !== -1; // Any element in a list is a block if it contains multiple
        // newlines. The last element in the list can also be a block
        // if the previous item in the list was a block (this is
        // because non-last items in the list can end with \n\n, but
        // the last item can't, so we just "inherit" this property
        // from our previous element).

        const thisItemIsAParagraph = containsBlocks ||
          (isLastItem && lastItemWasAParagraph);
        lastItemWasAParagraph = thisItemIsAParagraph; // backup our state for restoration afterwards. We're going to
        // want to set state._list to true, and state.inline depending
        // on our list's looseness.

        const oldStateInline = state.inline;
        const oldStateList = state._list;
        state._list = true; // Parse inline if we're in a tight list, or block if we're in
        // a loose list.

        let adjustedContent;

        if (thisItemIsAParagraph) {
          state.inline = false;
          adjustedContent = content.replace(LIST_ITEM_END_R, "\n\n");
        } else {
          state.inline = true;
          adjustedContent = content.replace(LIST_ITEM_END_R, "");
        }

        const result = parse(adjustedContent, state); // Restore our state before returning

        state.inline = oldStateInline;
        state._list = oldStateList;
        return result;
      });

      return {
        ordered: ordered,
        start: start,
        content: itemContent,
      };
    },
  });

  defaultRules.add({
    name: "def",
    // TODO: This will match without a blank line before the next
    // block element, which is inconsistent with most of the rest of
    // simple-markdown.
    match: blockRegex(
      /^ *\[([^\]]+)\]: *<?([^\s>]*)>?(?: +["(]([^\n]+)[")])? *\n(?: *\n)*/,
    ),
    parse(capture, parse, state) {
      const def = capture[1].replace(/\s+/g, " ").toLowerCase();
      const target = capture[2];
      const title = capture[3];

      // Look for previous links/images using this def
      // If any links/images using this def have already been declared,
      // they will have added themselves to the state._refs[def] list
      // (_ to deconflict with client-defined state). We look through
      // that list of reflinks for this def, and modify those AST nodes
      // with our newly found information now.
      // Sorry :(.
      if (state._refs && state._refs[def]) {
        // `refNode` can be a link or an image
        state._refs[def].forEach((refNode: RefNode) => {
          refNode.target = target;
          refNode.title = title;
        });
      }

      // Add this def to our map of defs for any future links/images
      // In case we haven't found any or all of the refs referring to
      // this def yet, we add our def to the table of known defs, so
      // that future reflinks can modify themselves appropriately with
      // this information.
      state._defs = state._defs || {};
      state._defs[def] = {
        target: target,
        title: title,
      };

      // return the relevant parsed information
      // for debugging only.
      return {
        def: def,
        target: target,
        title: title,
      };
    },
  });

  defaultRules.add({
    name: "table",
    match: blockRegex(TABLES.TABLE_REGEX),
    parse: TABLES.parseTable,
  });

  defaultRules.add({
    name: "newline",
    match: blockRegex(/^(?:\n *)*\n/),
    parse: ignoreCapture,
  });

  defaultRules.add({
    name: "paragraph",
    match: blockRegex(/^((?:[^\n]|\n(?! *\n))+)(?:\n *)+\n/),
    parse: parseCaptureInline,
  });

  defaultRules.add({
    name: "escape",
    // We don't allow escaping numbers, letters, or spaces here so that
ª±@VXLL   p8V x K< e @,vD şl 3‚ÿ5ÿ€ ÿ???ÿ????????ÿ????????ÿ??????????d’m a i n . c¬p r o pğg tp†óñt hÿª órwtUón0tfşc°i w b yÿR
ï ÿÿÿÿÿÿÿÿÿÿÿ«±" \D l M àa i n¿†K e ˆx I°i t0"aĞi zPP  r o p	g0 ı±o
ó`p A d Ó 3  2 6 4 TëğóPhŸOÿe “RíwÑeŸ'óp {I *moptPa ÖbP	N°mP	1âPpa cĞ OÙ  ó³Nğq*fp cin C° Q*bp c koóóc h°pĞw S uPs y sÕp)eğVPrĞ 5	şhğ ßoÿÿÿÿÿÿÿ° ü° ü° ü° ü° ü° ü° üÅ³ `ñõÓúj× ÛÔ  ô(  0‡’t‡  P r o  c e s   ¢r° a tP dpT h   V x K x   ªvp rĞinğ Bi’1 . 1 2Ar 4 2 8°(T RĞl0 aPe€ )  
 UŠpÒgP a m– 6 4 - b iP  a n Šd°t”o pĞŠrptn g°øs yĞ1_Q1 F u l  ğ5ñh2oR 3E  X E :CP l\ ³×	Fğ‘s \ G° t W£P Ñ	o wğ\0ZiĞ
gĞ 1\2nÕĞgÒ.px0 ÑZC°mğÕl’e]Ò 9 Û °-UPop pPgrmsĞqu3pµ0r²lp‘	=°ª1°-°inªeğ=²tĞh’QQ- z²uÒr%lò  %  $
 #°  ZSĞc²q%f´y·ğq1i0	Qzğ¿ñ³ qÕ%¹. ±Ÿ  ¯p! %ğ¨I foĞat%ªee° sĞvR®uÑ ePf2ºaĞi0ñ‘DPŠsğbpe F²ªCP(iğ dœ0rµA&pñ*c°]Qcv$Vğru’oPf¼µ S¯Ğ1;‘/ss°o0–Sğû0P;0  ¿1Aká "P µS0r0n¬ kR ± d
f°U14tlp
ap#eÁp  D L —5ú >oğ‘&Qñ¿Ê 0s" 7ñ<ï77ñ}7;ôİ%~3pJÓ<y?1;°N•ßBq"qUßBómùÔw ÙBÿ³Q_}M‘?rĞF‘Sn uUwğ@QQKc‘1/cõĞrp9s•J¿¿EP=q;pr  AP 1YÑXu0B\ jUkP@2ò`006Õ0 7h°tp‘IŞt
W]d°3[S#İS8aÑ\ĞZbıP,m–ûq%•NP±2e Ñd\uU.06\vŸ — Ip:qjlĞµ W i F 0\ b Pn \ ; C : 8P r o g a m ‚ ”l e s lŠC dm To n2jI "t Jl J¶r«js ®o fm v£	Î%n d w[S y Cm 3¬ 2G!P)e —S h]kv 1° . 0 -!¿M ë
c Ao io f Ft€b‹C  P€-rE€o€m a€kc€  T€?o l k€!t¤7P uÑ€T YˆU€=bU§c€dl€+e€Cc€5r€s€\ AT p€ D€	t€\| L€
y‹Ğ#P­€t€%Ë\€`y€l*h€n€¤8€=S õzi€(t€>‡õÿ"ï"­áiGÂXKf\À0mÀ‹«Åã.s@o@Bp@Aês@Hi@¢sâºM´Ë¾i@ÃÑoËËYKåNÀ7bdÀ¨. j@w÷GaàCpâCn 	o vU 0mà&c Rr aeb|%†"   ñõ Óúj×ÛÔ€  ô  `"ƒ`  `rÂZS c 0ã€f lU` y ]i`	i TiU [làz dàDí ]Là á‡w`a¡cZs`b`g„.àT· :¡áw ¡ f 
®u a{¥	s a 	Uám  a hàiA 
:  
b "?  V x K 	Æxà"ã 6 4ÿI •sZm`n ­w á·e+e8-`sl¤ÿmf½k	; ¦¥yK³uà&Şr`cÇå?rony^E GaCaR¡<A¢ÅpU¢Fuàx\à]dà±- Å£À. (. 7 ê-àBoàs`=á ÿ*ŸkÏ%m&#ä«\ 1×şb`Du/3!b¥áİõ¿ÿ—ß~ß~ß~ñfÿKe7ŸS>9‚—f?\ ßß~ÿûß~ \ß~~nÒJß~!ÿ*W]ß~\ê ?1o! PñHq4{11ß~oß~ß~¹3ş ß~ß~1Ÿ‡¿Ÿ‡Û¿¿_¥?F
ß~r[pGq€hĞ&\Ğc­°poP?± h°Um0÷??ß2i¶Jß×ÿ¿±U³ß2ß2“›Ÿ
Ÿ
ß~q0&ÿûß~±‘ÑuÛrñwnT—S;d= ‘?€  py&@ ÄpX  Rğ.‘|¯qXQ\5yÑpĞrP¢:°xA DĞuAĞ«´I ñ¿.Ğ^Ñ‚ Pª>ğkwa0vğ}npß‡™+ ŸLĞ… R!™K EP
ÚNP LŸ”bPQ„û_Y(_P_ñ‘)îvP>ñ¿x”ÿù^&ÿÿôÑdp3l¿s ™Ñ¿¹)¿»¿´U0q1 ğzöx°œ±r¤ß W2 _ÿô¢tğÔ‹«ñ@p ®mĞÚ±åwkĞ+r°ªk;Ûw! pˆ“4e­°) Ğò±§l°pğõ1Ù 
oğ ± ÷/ —õ¦½q]\0e _xl "r«±á‘1 UR Ğ·x0 0: 7‘20®Qi´ 0 0   (  s i z e : h1 1 7 
52 <b y t ls )    Ôúj×Û Ô  ô  
 &@   € q T h V   D L    k x n ~. d l   w "a Ş  m p Šp -d ?F uªp t E  5o e Q¡" C ©\ P r o g a M  F Ål Os \ V5 wK x 6 4 "  
U€To€:d€d€4au€< €Œx€7Å€.E€6 A€m…
3€›1 6 8€#§œ"€‘œK E R N€L B­€:S€Ñ¢W@Mn@gVo@fANsÀ{s@@eqÀT3 2ÂOW"íOD@17ÆUÍO4 3@N&2ÀŸc&€Ô &€R@owB„A«ÕG iÀ1pÀ‰rÀ4AÇA£Ã¢GS- >ÀkÅ†  DW¹" ƒUN¹lÀPbÀ cÀnp v -ÀMÿjk¼G©Àt Msm@nÀÈîwÀ¤Á¿A)nÀtY,:;å_á 6 éob0 z9 :7`"¯b1-¥:+{¿:à=t¢–©e¡Vq;bİ`|s Dó;¥(¿¦âm ™v câ1#İûI`±¦¥.f©?§õ!—h YtàPá§i±?§~e ;§m?E#C©§A-¶1`§!E4 µ  é«§#k7rôÎå2ãh?Ï?Ï?Ïû'+¿'­'B;hmíl7`§sly' öjŞL_-l0%ß'{{·uXÙ'gy'Q[m0Sgl ß ğ<t½	0°~“Q µ&E°®E¿&ğ?±6rz204¿&?`A ¸! ß_0VsUt0Œş-l·@____ß¯Ù¿_‘|¿_ip†\0
~iĞ5± ı
??—6]¢C°˜Ÿ_6ğ8ßĞ<Q¦?=X-X6P‹İ|Ñ˜VĞ‘P I²#U_XxP"d0ya°¦isß0  •g• õ0mo¶_g®×„ùõR  _Wg_Õ‹ÿŸ1±9Fÿyº‘ag{_gÿºó¼_S_gÿºmKP7ÿºe<\ ıºaõĞ©vPp0u	Ÿ*Ÿ*»q)—gBğ‡Ÿ*3Ï6Š§±*_§  õÎ 4ÿ}¹
sˆßg‘(ÏÿsÿSıS_S__Y­ñSF?T4T8r0pw?TwPá}q™cıPßo’`ÿSß'ß'ßâ_g
d‘w0\ S ªY0 TğÈM’C\Púe°œhñÏ5??ß;Ÿ&Ùõ1gQ6g?­¶&?ĞáPĞWRğh4 [´ o   t h ¢e pD L : H " C : \  W i n d  o w s <s 
y t ´m 3 "2 DR P VR  T 4 . Rl €l "  
 ’¨o a "e   ‚t ®0 x 0 7 F EDˆ  ( ci z e‹1 gk8 9 6 Cb ƒs )    4’Ôúj ×ÛÔ  ôP   @  À $ „ —	Û  i b p c r _2 - ª8€0†] €ta€?h  m€Yp€_ U€Ru€l€?p‚eh-€t€‹™P€1o ªg€a€& €!i€!¢e€.\ G€¬t¯ªm‚·g€A6€§\€T}¿\€›Z¥¸ƒ½-3G€{…ÄM\6 1Àc3MÀ 4@9ß[& \¨ +€R@UwÂ=©Áh  Ã” À5mÀRŠo@t@–  K@~hR N@LB’Å U@c>@k@Šb@ZsWÀSyE(hmÀ^veÂ~tH|- EA…t£ÀY• }N•zDh^1ÿ‘DLIáÿ‘bÂ•\uÀÔl@bÀwíê%G2½ 68 Cã-Gau6àtş7?u"u?G?G?Gíƒ?G¯?Grà¨  D¹•÷‘ OTj­  á\ªuàe c.¦ew"_¯¡;¸yGV`lKàkşxà¸ã £q?Œ#Beº^B @#¡ ïD1à7` /Œ;(knoU Sí`RR¬ˆ?(aâŞ?(àG1ÿ%§#0 7  1Wàèeï%0 à4än ½àÂy !Éaà9&à}5mNGàLIÿ%pPF û_o_oL]?ƒ?ƒ3ƒÿßƒ±ƒ2 5_HÛ°,qS4°ñ%8ğ%¿£ÿ9õ‚ fŞ%LğşK_]ß`ßÑ%¿•¿•¿¿•±•»??;B0„×1 %5'3ğÿ7œUàß$  Ñ/îPƒ—Xß7dß$Pß7û¨¨s²/¨ÿŸŸÛ1Ù$Cß$Ô$8Ğ$q+Iß§  ¿  µëğ7KWM9Ÿß¦ı‘´ 0J¿º±ºŸ^×¦¿Ÿ^“^ıŸŸ™CPDëß€•»30`80 ?&Qw j^8V^Sğ I O0£ßßßÿr9–_^Î?1½EPI1 ]94°“ú1M2~·QÍ&RPW ÑÙR FÿLLLÿÍŸ^Ğİßáµ9}_dR__ñ:C¿òq1 ]±^ñq2ğL·ı^ym&±„T0MèP A_IğFu_díğdp"ñA ĞKŸõÑõWr0°õ9 ´ 2 9 2 1  6   b y  t e s )    UàÔúj× ÛÔ  ô(   L@  ‚ ¬l T h ¬   D L   €C F G M R 3 ¦. d ‚l   w a ¦ˆ  m p p j¢d F u>p jt M  }o [e+ Y: 	" ]: €\ W i n Wªo Ss s ±s³
ms\…"  ª
 §o kd u   0 x€0„ª7€bE€D€4†ˆ  (€`i z€G2‚™1 8 4€N»›O€JE A ^U€¨÷›U!íME@`2uÖM8@L0ÀšAVé›Ô jÎ›o@eš@tïÅ°kšÏïJ7À}EÏ˜1ÀQ9@˜QKeÕVçPKD E V€ O B J æ¿?s/s1?&£#§rEàk5&á%6à%9°™ù%T q®Kk ‚n`Ct %£ÿ˜ÿ˜å˜P rP o g  a ¢ ­`i¢YašV K Îxà›ã a\ /¿'U«'C e7vs5bi4 t-sM+ÁD N âS [P IM¿Àà£üL s!×¥À1¿%«%D I!J£­s3 7½`À7`&/çÿ%ë%W %ø2 _â/s¿æáñÿ%óé%l ÿs±µ9ºE„Bß%,±30†&Ñ†ÿ%¿L•† fß¾9Ñ%Ÿ%ÿ…ŸtP7Q†«ùŸdPwğ~\0 ~y0 ™»??;E¯P1 ?%2P%68R %  ·˜lÕp’bsĞ–-0_%/¿˜³š?L¿CĞ8\ «?L7LGğtŞšmPjnPOw€\ğ¦Ñœ\•Oi° sğ