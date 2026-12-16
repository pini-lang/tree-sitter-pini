/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// 骨架规则：仅识别空白与两种行注释，用于打通生成、corpus 与编辑器链路。
module.exports = grammar({
  name: 'pini',

  extras: $ => [/\s/],

  rules: {
    source_file: $ => repeat(choice($.line_comment, $.doc_comment)),

    line_comment: $ => token(seq(';', /[^\n]*/)),

    doc_comment: $ => token(seq('#', /[^\n]*/)),
  },
});
