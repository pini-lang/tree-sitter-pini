/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// 二元运算符优先级与后缀链层级；数值越大结合越紧。
const PREC = {
  OR: 1,
  AND: 2,
  EQUALITY: 3,
  COMPARISON: 4,
  BITWISE: 5,
  ADDITIVE: 6,
  MULTIPLICATIVE: 7,
  CAST: 8,
  UNARY: 9,
  POSTFIX: 10,
  PRIMARY: 11,
};

const KEYWORDS = [
  'var', 'let', 'func', 'enum', 'object', 'if', 'elif', 'else', 'match', 'case',
  'while', 'step', 'for', 'in', 'try', 'return', 'break', 'continue', 'self', 'own',
  'defer', 'import', 'export', 'nil', 'capture', 'await', 'wait', 'unsafe', 'test',
  'foreign', 'detach', 'pass', 'using', 'given', 'unroll', 'weak', 'as',
  'struct', 'trait', 'impl',
];

const ASSIGN_OPS = [
  '=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=',
];

const BINARY_OPS = [
  ['||', PREC.OR],
  ['&&', PREC.AND],
  ['==', PREC.EQUALITY],
  ['!=', PREC.EQUALITY],
  ['<', PREC.COMPARISON],
  ['>', PREC.COMPARISON],
  ['<=', PREC.COMPARISON],
  ['>=', PREC.COMPARISON],
  ['&', PREC.BITWISE],
  ['|', PREC.BITWISE],
  ['^', PREC.BITWISE],
  ['<<', PREC.BITWISE],
  ['>>', PREC.BITWISE],
  ['+', PREC.ADDITIVE],
  ['-', PREC.ADDITIVE],
  ['*', PREC.MULTIPLICATIVE],
  ['/', PREC.MULTIPLICATIVE],
  ['%', PREC.MULTIPLICATIVE],
];

const UNARY_OPS = ['-', '+', '!', '~', '^', '&', '++', '--', 'await', 'wait', 'unsafe', 'weak'];

const IDENTIFIER_PATTERN =
  /[\p{L}_][\p{L}\p{Nd}_\u0300-\u036f\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]*/;

function commaSep(rule) {
  return optional(seq(rule, repeat(seq(',', rule)), optional(',')));
}

// 块体两种形态共用成员行：缩进体以 INDENT/DEDENT 包裹，顶格体由成员行自带的换行收束。
function blockBody($, rule) {
  return choice(
    seq($._indent, repeat(rule), $._dedent),
    repeat1(rule),
  );
}

module.exports = grammar({
  name: 'pini',

  word: $ => $.identifier,

  extras: $ => [$.comment, /\s/],

  externals: $ => [
    $._newline,
    $._indent,
    $._dedent,
    $.comment,
    $.string_start,
    $._string_content,
    $.interpolation_start,
    $.string_end,
    $._interpolation_end,
  ],

  reserved: {
    global: _ => [...KEYWORDS, 'true', 'false'],
  },

  conflicts: $ => [
    [$.enum_declaration],
    [$.struct_declaration],
    [$.object_declaration],
    [$.given_block],
    [$.trait_declaration],
    [$.impl_block],
    [$.import_block],
    [$.export_block],
    [$.foreign_block],
    [$._variants_body],
    [$._struct_body],
    [$._fields_body],
    [$._trait_body],
    [$._impl_body],
    [$._primary_expression, $.generic_expression],
    [$.return_statement],
    [$.break_statement],
    [$.continue_statement],
    [$.labelled_statement, $._primary_expression],
    [$.assignment_statement, $.expression_statement],
    [$.variable_declaration],
    [$.pattern, $._primary_expression],
    [$.pattern, $.enum_case],
    [$.if_statement],
    [$.block_name, $.enum_declaration, $.object_declaration, $.given_block, $.struct_declaration, $.trait_declaration],
  ],

  rules: {
    source_file: $ => repeat($._top_level_declaration),

    // 顶层声明：块头形状与行首记号决定种类。
    _top_level_declaration: $ => choice(
      $.import_block,
      $.export_block,
      $.foreign_block,
      $.given_block,
      $.struct_declaration,
      $.object_declaration,
      $.enum_declaration,
      $.trait_declaration,
      $.impl_block,
      $.function_declaration,
    ),

    import_block: $ => seq(
      '[', field('name', $.block_name), optional($.generic_parameters), '|', 'import', ']',
      $._newline,
      repeat(seq($.import_entry, $._newline)),
    ),

    import_entry: $ => seq(
      field('alias', $._name),
      '=',
      field('path', $.string),
    ),

    export_block: $ => seq(
      '[', field('name', $.block_name), optional($.generic_parameters), '|', 'export', ']',
      $._newline,
      repeat(seq($.export_entry, $._newline)),
    ),

    export_entry: $ => seq(
      field('name', $._name),
      optional(seq('|', field('target', $._name))),
      '=',
      field('symbol', $._name),
    ),

    foreign_block: $ => seq(
      '[', field('name', $.block_name), '|', 'foreign', ']',
      $._newline,
      repeat(seq($.foreign_symbol, $._newline)),
    ),

    foreign_symbol: $ => seq(
      field('name', $._name),
      repeat(seq('|', field('flag', $._name))),
      ':',
      field('type', $._type),
    ),

    given_block: $ => seq(
      '[', field('name', $._name), optional($.generic_parameters), '|', 'given', ']',
      $._newline,
      optional($._fields_body),
    ),

    struct_declaration: $ => seq(
      choice(
        seq('(', field('name', $._name), optional($.generic_parameters), ')'),
        seq('[', field('name', $._name), optional($.generic_parameters), '|', 'struct', ']'),
      ),
      $._newline,
      optional($._struct_body),
    ),

    object_declaration: $ => seq(
      choice(
        seq('{', field('name', $._name), optional($.generic_parameters), '}'),
        seq('[', field('name', $._name), optional($.generic_parameters), '|', 'object', ']'),
      ),
      $._newline,
      optional($._fields_body),
    ),

    enum_declaration: $ => seq(
      choice(
        seq('[', field('name', $._name), optional($.generic_parameters), ']'),
        seq('[', field('name', $._name), optional($.generic_parameters), '|', 'enum', ']'),
      ),
      $._newline,
      optional($._variants_body),
    ),

    trait_declaration: $ => seq(
      choice(
        seq('<', field('name', $._name), optional($.generic_parameters), '>'),
        seq('[', field('name', $._name), optional($.generic_parameters), '|', 'trait', ']'),
      ),
      $._newline,
      optional($._trait_body),
    ),

    impl_block: $ => seq(
      choice(
        seq('(', '(', field('name', $._name), optional($.generic_parameters), ')', ')'),
        seq('{', '{', field('name', $._name), optional($.generic_parameters), '}', '}'),
        seq('[', '[', field('name', $._name), optional($.generic_parameters), ']', ']'),
        seq('<<', field('name', $._name), optional($.generic_parameters), '>>'),
        seq('[', '[', field('name', $._name), optional($.generic_parameters), '|', field('header', $.impl_header), ']', ']'),
      ),
      $._newline,
      optional($._impl_body),
    ),

    impl_header: $ => choice(
      'struct',
      'object',
      'trait',
      seq('impl', optional(field('conforms', $.impl_trait_list)), optional(seq(',', field('constraints', $.impl_constraint_list)))),
      seq('impl', field('constraints', $.impl_constraint_list)),
    ),

    impl_trait_list: $ => seq($._name, repeat(seq('+', $._name))),

    impl_constraint_list: $ => seq($.impl_constraint, repeat(seq(',', $.impl_constraint))),

    impl_constraint: $ => seq(field('name', $._name), ':', field('type', $._type)),

    function_declaration: $ => seq(
      field('name', $._name),
      optional(seq('|', field('modifier', choice('func', 'test', 'self', 'own', 'foreign', 'unsafe')))),
      optional($.generic_parameters),
      field('parameters', $.parameter_list),
      optional(seq(choice('->', '=>'), field('return_type', $._type))),
      ':', choice($.block, seq($._statement, optional($._newline))),
    ),

    generic_parameters: $ => seq(
      '<',
      commaSep($.generic_parameter),
      '>',
    ),

    generic_parameter: $ => seq(
      field('name', $.type_identifier),
      optional(seq(':', field('constraint', $._type))),
    ),

    parameter_list: $ => seq(
      '(',
      commaSep($.parameter),
      ')',
    ),

    parameter: $ => seq(
      repeat(choice('own', 'using', 'self')),
      field('name', choice($._name, alias('self', $.identifier))),
      optional(seq(':', field('type', $._type))),
      optional(seq('=', field('default', $._expression))),
    ),

    // 块体：缩进形态与顶格形态共用成员行规则。
    _fields_body: $ => blockBody($, $.field_item),

    _struct_body: $ => blockBody($, choice($.field_item, $.embedded_field_item)),

    _variants_body: $ => blockBody($, choice($.variant_item, $.field_item)),

    _trait_body: $ => blockBody($, $.method_item),

    _impl_body: $ => blockBody($, choice($.field_item, $.method_item)),

    field_item: $ => seq(
      $.field_declaration,
      $._newline,
    ),

    field_declaration: $ => seq(
      field('name', $._name),
      ':',
      field('type', $._type),
      optional(seq('=', field('value', $._expression))),
    ),

    embedded_field_item: $ => seq(
      $.embedded_field,
      $._newline,
    ),

    embedded_field: $ => $.identifier,

    variant_item: $ => seq(
      $.variant_declaration,
      $._newline,
    ),

    variant_declaration: $ => seq(
      field('name', $._name),
      optional(seq('|', 'case')),
      optional($.variant_payload),
    ),

    variant_payload: $ => seq(
      '(',
      commaSep($.variant_field),
      ')',
    ),

    variant_field: $ => field('type', $._type),

    method_item: $ => seq(
      $.method_declaration,
      optional($._newline),
    ),

    method_declaration: $ => seq(
      field('name', $._name),
      optional(seq('|', field('modifier', choice('self', 'own', 'foreign', 'unsafe')))),
      field('parameters', $.parameter_list),
      optional(seq(choice('->', '=>'), field('return_type', $._type))),
      optional(seq(':', $._body)),
    ),

    // 语句
    _statement: $ => choice(
      $.variable_declaration,
      $.if_statement,
      $.while_statement,
      $.for_statement,
      $.match_statement,
      $.labelled_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.pass_statement,
      $.unroll_statement,
      $.defer_statement,
      $.detach_statement,
      $.capture_statement,
      $.assignment_statement,
      $.expression_statement,
    ),

    block: $ => seq(
      $._newline,
      $._indent,
      repeat(seq($._statement, optional($._newline))),
      $._dedent,
    ),

    _body: $ => choice($.block, $._statement),

    _inline_defer_body: $ => choice(
      $.assignment_statement,
      $.expression_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.pass_statement,
      $.detach_statement,
    ),

    variable_declaration: $ => seq(
      choice('var', 'let'),
      field('pattern', choice($._name, $.parenthesized_expression)),
      optional(seq(':', field('type', $._type))),
      optional(seq('=', field('value', $._expression))),
    ),

    if_statement: $ => seq(
      'if',
      field('condition', $._expression),
      ':',
      $.block,
      repeat(seq('elif', field('condition', $._expression), ':', $.block)),
      optional(seq('else', ':', $.block)),
    ),

    while_statement: $ => seq(
      'while',
      field('condition', $._expression),
      ':',
      $.block,
      optional(seq('step', ':', $.block)),
    ),

    for_statement: $ => seq(
      'for',
      field('pattern', choice($._name, $.parenthesized_expression)),
      'in',
      field('iterable', $._expression),
      ':',
      $.block,
      optional(seq('step', ':', $.block)),
    ),

    match_statement: $ => seq(
      'match',
      field('subject', $._expression),
      ':',
      $._newline,
      $._indent,
      repeat($.case_clause),
      $._dedent,
    ),

    case_clause: $ => seq(
      'case',
      $.pattern,
      ':',
      $.block,
    ),

    pattern: $ => choice(
      seq('.', field('name', $._name), $.pattern_bindings),
      seq(field('enum', $._name), '.', field('name', $._name), $.pattern_bindings),
      $._expression,
    ),

    pattern_bindings: $ => seq(
      '(',
      commaSep($.pattern_binding),
      ')',
    ),

    pattern_binding: $ => choice(
      seq(field('label', $._name), ':', field('name', $._name)),
      field('name', $._name),
    ),

    labelled_statement: $ => seq(
      field('label', $._name),
      '|',
      choice($.if_statement, $.while_statement, $.for_statement),
    ),

    return_statement: $ => seq('return', optional(field('value', $._expression))),

    break_statement: $ => seq('break', optional(field('label', $._name))),

    continue_statement: $ => seq('continue', optional(field('label', $._name))),

    pass_statement: $ => 'pass',

    detach_statement: $ => seq('detach', field('value', $._expression)),

    capture_statement: $ => seq('capture', field('name', $._name)),

    unroll_statement: $ => seq(
      'unroll',
      field('pattern', choice($._name, $.parenthesized_expression)),
      'in',
      field('iterable', $._expression),
      ':',
      $.block,
    ),

    defer_statement: $ => choice(
      seq('defer', ':', $.block),
      seq('defer', field('body', $._inline_defer_body)),
    ),

    assignment_statement: $ => seq(
      field('left', $._expression),
      field('operator', choice(...ASSIGN_OPS)),
      field('right', $._expression),
    ),

    expression_statement: $ => field('expression', $._expression),

    // 表达式
    _expression: $ => choice(
      $.binary_expression,
      $.try_expression,
      $._cast_expression,
    ),

    _cast_expression: $ => choice(
      $._unary_expression,
      $.cast_expression,
    ),

    cast_expression: $ => prec.left(PREC.CAST, seq(
      field('value', choice($._unary_expression, $.cast_expression)),
      'as',
      field('type', $._type),
    )),

    try_expression: $ => prec.right(seq(
      'try',
      field('operand', $._expression),
      'else',
      field('error', $._name),
      ':',
      choice($.block, $._try_inline_handler),
    )),

    _try_inline_handler: $ => choice(
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.pass_statement,
    ),

    binary_expression: $ => choice(
      ...BINARY_OPS.map(([op, precedence]) =>
        prec.left(precedence, seq(
          field('left', $._expression),
          field('operator', op),
          field('right', $._expression),
        ))
      ),
    ),

    _unary_expression: $ => choice(
      $._postfix_expression,
      $.unary_expression,
    ),

    unary_expression: $ => prec(PREC.UNARY, seq(
      field('operator', choice(...UNARY_OPS)),
      field('operand', $._unary_expression),
    )),

    _postfix_expression: $ => choice(
      $._primary_expression,
      $.call_expression,
      $.member_expression,
      $.subscript_expression,
      $.slice_expression,
      $.postfix_unwrap_expression,
    ),

    call_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('function', $._postfix_expression),
      field('arguments', $.argument_list),
    )),

    member_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('object', $._postfix_expression),
      '.',
      field('property', choice($._name, $.integer_literal)),
    )),

    subscript_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('object', $._postfix_expression),
      '[',
      field('index', $._expression),
      ']',
    )),

    slice_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('object', $._postfix_expression),
      '[',
      optional(field('start', $._expression)),
      ':',
      optional(field('end', $._expression)),
      ']',
    )),

    postfix_unwrap_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('value', $._postfix_expression),
      '!',
    )),

    _primary_expression: $ => choice(
      $.integer_literal,
      $.float_literal,
      $.string,
      $.boolean_literal,
      $.nil_literal,
      $._name,
      $.self_expression,
      $.enum_case,
      $.parenthesized_expression,
      $.array_literal,
      $.brace_literal,
      $.lambda_expression,
      $.generic_expression,
    ),

    self_expression: $ => 'self',

    enum_case: $ => seq('.', field('name', $._name)),

    argument_list: $ => seq(
      '(',
      commaSep($._argument),
      ')',
    ),

    _argument: $ => choice(
      seq(field('name', $._name), '=', field('value', $._expression)),
      $._expression,
    ),

    parenthesized_expression: $ => seq(
      '(',
      commaSep($._argument),
      ')',
    ),

    array_literal: $ => seq(
      '[',
      commaSep($._expression),
      ']',
    ),

    brace_literal: $ => seq(
      '{',
      commaSep($._brace_item),
      '}',
    ),

    _brace_item: $ => choice(
      $.dictionary_entry,
      $._expression,
    ),

    dictionary_entry: $ => seq(
      field('key', $._expression),
      optional(seq(':', field('type', $._type))),
      '=',
      field('value', $._expression),
    ),

    lambda_expression: $ => seq(
      'func',
      field('parameters', $.parameter_list),
      optional(seq(choice('->', '=>'), field('return_type', $._type))),
      ':',
      $._body,
    ),

    generic_expression: $ => prec.dynamic(1, seq(
      field('name', $._name),
      field('type_arguments', $.type_arguments),
      field('arguments', $.argument_list),
    )),

    boolean_literal: $ => choice('true', 'false'),

    nil_literal: $ => 'nil',

    // 类型
    _type: $ => choice(
      $.pointer_type,
      $.optional_type,
      $.result_type,
      $._type_atom,
    ),

    _type_atom: $ => choice(
      $.type_identifier,
      $.qualified_type,
      $.generic_type,
      $.array_type,
      $.brace_type,
      $.parenthesized_type,
    ),

    pointer_type: $ => prec(1, seq('*', field('element', $._type))),

    result_type: $ => prec(1, seq('^', field('value', $._type))),

    optional_type: $ => choice(
      prec(1, seq('?', field('value', $._type))),
      prec.left(1, seq(field('value', $._type_atom), repeat1('?'))),
    ),

    qualified_type: $ => prec(2, seq(
      field('module', $.type_identifier),
      '.',
      field('name', $.type_identifier),
    )),

    generic_type: $ => prec(2, seq(
      field('name', $.type_identifier),
      field('arguments', $.type_arguments),
    )),

    type_arguments: $ => seq(
      '<',
      commaSep($._type),
      '>',
    ),

    array_type: $ => seq(
      '[',
      field('element', $._type),
      optional(','),
      ']',
    ),

    brace_type: $ => seq(
      '{',
      field('key', $._type),
      optional(seq(':', field('value', $._type))),
      optional(','),
      '}',
    ),

    parenthesized_type: $ => seq(
      '(',
      commaSep($._type_item),
      ')',
      optional(seq('->', field('return_type', $._type))),
    ),

    _type_item: $ => seq(
      optional(seq(field('label', alias($.type_identifier, $.identifier)), ':')),
      field('type', $._type),
    ),

    // 词法
    _name: $ => choice($.identifier, $.escaped_identifier),

    identifier: $ => IDENTIFIER_PATTERN,

    escaped_identifier: $ => /`[^`\n]+`/,

    type_identifier: $ => /[\p{L}_](?:[\p{L}\p{Nd}_\u0300-\u036f\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f])*/,

    block_name: $ => $._name,

    integer_literal: $ => token(choice(
      /0[xX][0-9a-fA-F]+/,
      /0[bB][01]+/,
      /0[oO][0-7]+/,
      /[0-9]+/,
    )),

    float_literal: $ => token(choice(
      /[0-9]+\.[0-9]+([eE][+-]?[0-9]+)?/,
      /[0-9]+[eE][+-]?[0-9]+/,
    )),

    string: $ => seq(
      $.string_start,
      repeat(choice($._string_content, $.interpolation)),
      $.string_end,
    ),

    interpolation: $ => seq(
      $.interpolation_start,
      field('expression', $._expression),
      $._interpolation_end,
    ),

    comment: $ => token(choice(
      seq(';', /[^\n]*/),
      seq('#', /[^\n]*/),
    )),
  },
});
