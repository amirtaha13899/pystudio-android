import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentMore, indentWithTab, redo, undo, undoDepth, redoDepth } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/**
 * VS Code-inspired dark syntax palette.
 * Keywords: purple · strings: orange · numbers: yellow · functions: blue
 * Comments: green · variables: light cyan
 */
export const studioHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], color: '#c586ff', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.docString, t.character], color: '#ffa657' },
  { tag: [t.number, t.integer, t.float, t.unit], color: '#facc15' },
  { tag: [t.bool, t.null, t.atom], color: '#f472b6' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName))], color: '#58a6ff', fontWeight: '600' },
  { tag: [t.className, t.typeName, t.namespace, t.standard(t.variableName)], color: '#7ee7c7' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#6f9f78', fontStyle: 'italic' },
  { tag: [t.variableName, t.definition(t.variableName), t.special(t.variableName)], color: '#a5d6ff' },
  { tag: [t.propertyName, t.attributeName], color: '#d2e4f7' },
  { tag: [t.operator, t.derefOperator, t.compareOperator, t.arithmeticOperator, t.logicOperator], color: '#e2e8f0' },
  { tag: [t.punctuation, t.separator, t.bracket, t.paren, t.squareBracket, t.brace], color: '#8fa3bd' },
  { tag: [t.meta, t.processingInstruction], color: '#c4b5fd' },
  { tag: t.invalid, color: '#ff6b6b', textDecoration: 'underline wavy' },
]);

export const editorTheme = EditorView.theme(
  {
    '&': {
      color: '#e6edf3',
      backgroundColor: '#0d1117',
      fontSize: 'var(--code-size, 15px)',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, 'Cascadia Code', Consolas, monospace",
      lineHeight: '1.65',
      overflow: 'auto',
      WebkitOverflowScrolling: 'touch',
      paddingBottom: '18vh',
    },
    '.cm-content': {
      caretColor: '#7dd3fc',
      padding: '10px 0 12px',
      minHeight: '100%',
    },
    '.cm-line': {
      padding: '0 12px 0 6px',
    },
    '.cm-gutters': {
      backgroundColor: '#0b0f17',
      color: '#4b5d75',
      border: 'none',
      borderRight: '1px solid #1b2432',
      paddingLeft: '2px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 9px 0 8px',
      minWidth: '28px',
      fontSize: 'calc(var(--code-size, 15px) - 2px)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#111a27',
      color: '#93c5fd',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(88, 166, 255, 0.065)',
    },
    '&.cm-focused .cm-cursor': {
      borderLeftColor: '#7dd3fc',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(96, 165, 250, 0.32) !important',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(250, 204, 21, 0.18)',
      outline: '1px solid rgba(250, 204, 21, 0.32)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(197, 134, 255, 0.22)',
      outline: '1px solid rgba(197, 134, 255, 0.6)',
      color: 'inherit',
    },
    '.cm-nonmatchingBracket': {
      backgroundColor: 'rgba(248, 113, 113, 0.22)',
    },
    '.cm-placeholder': {
      color: '#55657c',
      fontStyle: 'italic',
    },
    '.cm-panels': {
      backgroundColor: '#111827',
      color: '#e6edf3',
      borderColor: '#243044',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid #243044',
    },
    '.cm-search': {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '6px',
      padding: '8px 8px',
      fontFamily: "'Vazirmatn Variable', system-ui, sans-serif",
      fontSize: '13px',
    },
    '.cm-search br': {
      display: 'none',
    },
    '.cm-search input[type=text], .cm-search input[name=search], .cm-search input[name=replace]': {
      backgroundColor: '#0b1220',
      color: '#e6edf3',
      border: '1px solid #334155',
      borderRadius: '8px',
      padding: '7px 9px',
      minWidth: '110px',
      flex: '1 1 120px',
      fontSize: '14px',
      outline: 'none',
    },
    '.cm-search input:focus': {
      borderColor: '#60a5fa',
      boxShadow: '0 0 0 2px rgba(96, 165, 250, 0.18)',
    },
    '.cm-search button': {
      backgroundColor: '#1b2434',
      color: '#dbeafe',
      border: '1px solid #2d3a50',
      borderRadius: '8px',
      padding: '7px 10px',
      fontSize: '12px',
      cursor: 'pointer',
      fontFamily: "'Vazirmatn Variable', system-ui, sans-serif",
      minHeight: '34px',
    },
    '.cm-search button:hover': {
      backgroundColor: '#243149',
    },
    '.cm-search button[name=close]': {
      color: '#fca5a5',
      padding: '7px 10px',
      fontSize: '15px',
    },
    '.cm-search label': {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      color: '#a8b7ca',
      fontSize: '12px',
      whiteSpace: 'nowrap',
    },
    '.cm-tooltip': {
      backgroundColor: '#111a29',
      color: '#e6edf3',
      border: '1px solid #2b3a52',
      borderRadius: '10px',
      boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
      overflow: 'hidden',
      fontFamily: "'JetBrains Mono Variable', monospace",
      fontSize: '14px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
      fontFamily: "'JetBrains Mono Variable', monospace",
      maxHeight: '190px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
      padding: '7px 10px',
      lineHeight: '1.35',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: '#1e3a5f',
      color: '#ffffff',
    },
    '.cm-completionIcon': {
      opacity: '0.9',
      paddingRight: '6px',
    },
    '.cm-tooltip.cm-tooltip-below': {
      marginTop: '4px',
    },
  },
  { dark: true }
);

/**
 * Create the CodeMirror editor.
 */
export function createEditor({ parent, doc, onChange, onFocusChange, onSelectionChange }) {
  const extensions = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      drawSelection(),
      dropCursor(),
      indentOnInput(),
      // PEP 8 uses four spaces; CodeMirror's Python default is two.
      indentUnit.of('    '),
      EditorState.tabSize.of(4),
      bracketMatching(),
      closeBrackets(),
      autocompletion({
        activateOnTyping: true,
        maxRenderedOptions: 40,
        // On a phone, Enter must always insert a new line. Suggestions stay
        // available for tapping and can be accepted with Tab on a keyboard.
        defaultKeymap: false,
      }),
      search({ top: true }),
      highlightSelectionMatches(),
      python(),
      syntaxHighlighting(studioHighlight),
      editorTheme,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        autocapitalize: 'off',
        autocorrect: 'off',
        spellcheck: 'false',
        'aria-label': 'ویرایشگر کد پایتون',
      }),
      placeholder('# کد پایتون خود را اینجا بنویسید…'),
      keymap.of([
        ...closeBracketsKeymap,
        ...completionKeymap.filter((binding) => binding.key !== 'Enter'),
        { key: 'Tab', run: acceptCompletion },
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        indentWithTab,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && onChange) onChange(update.state.doc.toString());
        if (update.focusChanged && onFocusChange) onFocusChange(update.view.hasFocus);
        if ((update.selectionSet || update.docChanged) && onSelectionChange) {
          onSelectionChange(update.state);
        }
      }),
  ];

  const view = new EditorView({ state: EditorState.create({ doc, extensions }), parent });

  /**
   * Replace the document and reset undo history. Used when another file is opened,
   * so Undo can never bring back text from the previous file.
   */
  view.setStudioDocument = (nextDoc) => {
    view.setState(EditorState.create({ doc: nextDoc, extensions }));
    view.scrollDOM.scrollTop = 0;
  };

  return view;
}

export function getUndoRedoState(view) {
  return {
    canUndo: undoDepth(view.state) > 0,
    canRedo: redoDepth(view.state) > 0,
  };
}

export const editorCommands = {
  undo,
  redo,
  indentMore,
  openSearchPanel,
};
