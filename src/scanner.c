#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// 外部扫描器：产出布局记号（换行、缩进、反缩进）、注释与字符串分片。
// 扫描器失败调用不留副作用：所有状态只在成功返回记号时更新。
enum TokenType {
  NEWLINE,
  INDENT,
  DEDENT,
  COMMENT,
  STRING_START,
  STRING_CONTENT,
  INTERPOLATION_START,
  STRING_END,
  INTERPOLATION_END,
};

#define MAX_INDENTS 64
#define MAX_MODES 32

typedef enum {
  MODE_STRING = 0,
  MODE_INTERPOLATION = 1,
} ModeKind;

typedef struct {
  uint8_t kind;
} ModeEntry;

typedef struct {
  uint32_t indents[MAX_INDENTS];
  uint8_t indent_depth;
  bool indentation_done;
  bool dedent_pending;
  uint32_t pending_width;
  ModeEntry modes[MAX_MODES];
  uint8_t mode_depth;
} Scanner;

static inline void advance(TSLexer *lexer) {
  lexer->advance(lexer, false);
}

static inline void skip(TSLexer *lexer) {
  lexer->advance(lexer, true);
}

static void reset_state(Scanner *scanner) {
  memset(scanner, 0, sizeof(Scanner));
  scanner->indents[0] = 0;
  scanner->indent_depth = 1;
}

static void push_mode(Scanner *scanner, ModeKind kind) {
  if (scanner->mode_depth < MAX_MODES) {
    scanner->modes[scanner->mode_depth].kind = (uint8_t)kind;
    scanner->mode_depth++;
  }
}

static bool top_mode_is(Scanner *scanner, ModeKind kind) {
  if (scanner->mode_depth == 0) {
    return false;
  }
  return scanner->modes[scanner->mode_depth - 1].kind == (uint8_t)kind;
}

static void pop_mode(Scanner *scanner) {
  if (scanner->mode_depth > 0) {
    scanner->mode_depth--;
  }
}

static unsigned write_varint(char *buffer, unsigned size, uint32_t value) {
  while (value >= 0x80) {
    if (size >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
      return size;
    }
    buffer[size++] = (char)((value & 0x7F) | 0x80);
    value >>= 7;
  }
  if (size >= TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
    return size;
  }
  buffer[size++] = (char)value;
  return size;
}

static bool read_varint(const char *buffer, unsigned length, unsigned *offset, uint32_t *out) {
  uint32_t value = 0;
  unsigned shift = 0;
  while (*offset < length) {
    uint8_t byte = (uint8_t)buffer[(*offset)++];
    value |= (uint32_t)(byte & 0x7F) << shift;
    if ((byte & 0x80) == 0) {
      *out = value;
      return true;
    }
    shift += 7;
    if (shift >= 35) {
      return false;
    }
  }
  return false;
}

static bool scan_string(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  if (lexer->eof(lexer)) {
    return false;
  }

  int32_t c = lexer->lookahead;
  if (c == '\n') {
    return false;
  }
  if (c == '"') {
    if (!valid_symbols[STRING_END]) {
      return false;
    }
    advance(lexer);
    lexer->mark_end(lexer);
    lexer->result_symbol = STRING_END;
    pop_mode(scanner);
    return true;
  }
  if (c == '\\') {
    advance(lexer);
    if (lexer->eof(lexer) || lexer->lookahead == '\n') {
      return false;
    }
    advance(lexer);
    lexer->mark_end(lexer);
    lexer->result_symbol = STRING_CONTENT;
    return true;
  }

  bool has_content = false;
  // `${` 开启插值；其余 `$` 按普通字符并入内容。
  if (c == '$') {
    advance(lexer);
    if (!lexer->eof(lexer) && lexer->lookahead == '{') {
      if (!valid_symbols[INTERPOLATION_START]) {
        return false;
      }
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = INTERPOLATION_START;
      push_mode(scanner, MODE_INTERPOLATION);
      return true;
    }
    has_content = true;
  }
  while (!lexer->eof(lexer)) {
    c = lexer->lookahead;
    if (c == '"' || c == '\\' || c == '\n') {
      break;
    }
    if (c == '$') {
      lexer->mark_end(lexer);
      advance(lexer);
      if (!lexer->eof(lexer) && lexer->lookahead == '{') {
        lexer->result_symbol = STRING_CONTENT;
        return true;
      }
      continue;
    }
    advance(lexer);
    has_content = true;
  }
  if (!has_content) {
    return false;
  }
  lexer->mark_end(lexer);
  lexer->result_symbol = STRING_CONTENT;
  return true;
}

static bool scan_interpolation(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  for (;;) {
    if (lexer->eof(lexer)) {
      return false;
    }
    int32_t c = lexer->lookahead;
    if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f') {
      skip(lexer);
      continue;
    }
    if (c == ';' || c == '#') {
      if (!valid_symbols[COMMENT]) {
        return false;
      }
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        advance(lexer);
      }
      lexer->mark_end(lexer);
      lexer->result_symbol = COMMENT;
      return true;
    }
    if (c == '"') {
      if (!valid_symbols[STRING_START]) {
        return false;
      }
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = STRING_START;
      push_mode(scanner, MODE_STRING);
      return true;
    }
    if ((c == ')' || c == ']' || c == '}') && valid_symbols[INTERPOLATION_END]) {
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = INTERPOLATION_END;
      pop_mode(scanner);
      return true;
    }
    return false;
  }
}

void *tree_sitter_pini_external_scanner_create(void) {
  Scanner *scanner = calloc(1, sizeof(Scanner));
  if (scanner != NULL) {
    reset_state(scanner);
  }
  return scanner;
}

void tree_sitter_pini_external_scanner_destroy(void *payload) {
  free(payload);
}

unsigned tree_sitter_pini_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  unsigned size = 0;
  uint8_t flags = 0;
  if (scanner->indentation_done) {
    flags |= 1;
  }
  if (scanner->dedent_pending) {
    flags |= 2;
  }
  buffer[size++] = (char)flags;
  size = write_varint(buffer, size, scanner->pending_width);
  size = write_varint(buffer, size, scanner->indent_depth);
  uint32_t previous = 0;
  for (unsigned i = 1; i < scanner->indent_depth; i++) {
    size = write_varint(buffer, size, scanner->indents[i] - previous);
    previous = scanner->indents[i];
  }
  size = write_varint(buffer, size, scanner->mode_depth);
  for (unsigned i = 0; i < scanner->mode_depth; i++) {
    size = write_varint(buffer, size, scanner->modes[i].kind);
  }
  return size;
}

void tree_sitter_pini_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  reset_state(scanner);
  if (buffer == NULL || length == 0) {
    return;
  }
  unsigned offset = 0;
  uint8_t flags = (uint8_t)buffer[offset++];
  scanner->indentation_done = (flags & 1) != 0;
  scanner->dedent_pending = (flags & 2) != 0;
  uint32_t value = 0;
  if (!read_varint(buffer, length, &offset, &value)) {
    return;
  }
  scanner->pending_width = value;
  uint32_t depth = 0;
  if (!read_varint(buffer, length, &offset, &depth)) {
    return;
  }
  if (depth < 1) {
    depth = 1;
  }
  if (depth > MAX_INDENTS) {
    depth = MAX_INDENTS;
  }
  scanner->indent_depth = (uint8_t)depth;
  uint32_t previous = 0;
  for (unsigned i = 1; i < scanner->indent_depth; i++) {
    uint32_t delta = 0;
    if (!read_varint(buffer, length, &offset, &delta)) {
      return;
    }
    previous += delta;
    scanner->indents[i] = previous;
  }
  uint32_t mode_depth = 0;
  if (!read_varint(buffer, length, &offset, &mode_depth)) {
    return;
  }
  if (mode_depth > MAX_MODES) {
    mode_depth = MAX_MODES;
  }
  scanner->mode_depth = (uint8_t)mode_depth;
  for (unsigned i = 0; i < scanner->mode_depth; i++) {
    uint32_t kind = 0;
    if (!read_varint(buffer, length, &offset, &kind)) {
      return;
    }
    scanner->modes[i].kind = (uint8_t)kind;
  }
}

bool tree_sitter_pini_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  Scanner *scanner = (Scanner *)payload;

  if (top_mode_is(scanner, MODE_STRING)) {
    return scan_string(scanner, lexer, valid_symbols);
  }
  if (top_mode_is(scanner, MODE_INTERPOLATION)) {
    return scan_interpolation(scanner, lexer, valid_symbols);
  }

  for (;;) {
    if (lexer->eof(lexer)) {
      if (valid_symbols[NEWLINE]) {
        lexer->mark_end(lexer);
        lexer->result_symbol = NEWLINE;
        scanner->indentation_done = false;
        scanner->dedent_pending = false;
        return true;
      }
      if (scanner->indent_depth > 1 && valid_symbols[DEDENT]) {
        scanner->indent_depth--;
        lexer->mark_end(lexer);
        lexer->result_symbol = DEDENT;
        return true;
      }
      return false;
    }

    if (scanner->dedent_pending) {
      if (valid_symbols[DEDENT] && scanner->indent_depth > 1 &&
          scanner->indents[scanner->indent_depth - 1] > scanner->pending_width) {
        scanner->indent_depth--;
        if (scanner->indents[scanner->indent_depth - 1] <= scanner->pending_width) {
          scanner->dedent_pending = false;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = DEDENT;
        return true;
      }
      return false;
    }

    if (!scanner->indentation_done && (valid_symbols[INDENT] || valid_symbols[DEDENT]) &&
        lexer->get_column(lexer) == 0) {
      uint32_t width = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t' || lexer->lookahead == '\r') {
        if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
          width++;
        }
        skip(lexer);
      }
      if (lexer->eof(lexer)) {
        continue;
      }
      if (lexer->lookahead != '\n' && lexer->lookahead != ';' && lexer->lookahead != '#') {
        uint32_t top = scanner->indents[scanner->indent_depth - 1];
        if (width > top) {
          if (valid_symbols[INDENT]) {
            if (scanner->indent_depth < MAX_INDENTS) {
              scanner->indents[scanner->indent_depth] = width;
              scanner->indent_depth++;
            }
            scanner->indentation_done = true;
            scanner->dedent_pending = false;
            lexer->mark_end(lexer);
            lexer->result_symbol = INDENT;
            return true;
          }
        } else if (width < top) {
          if (valid_symbols[DEDENT] && scanner->indent_depth > 1) {
            scanner->indent_depth--;
            scanner->indentation_done = true;
            if (scanner->indents[scanner->indent_depth - 1] > width) {
              scanner->dedent_pending = true;
              scanner->pending_width = width;
            } else {
              scanner->dedent_pending = false;
            }
            lexer->mark_end(lexer);
            lexer->result_symbol = DEDENT;
            return true;
          }
        }
      }
    }

    if (lexer->eof(lexer)) {
      continue;
    }
    int32_t c = lexer->lookahead;

    if (c == ' ' || c == '\t' || c == '\r' || c == '\f') {
      skip(lexer);
      continue;
    }

    if (c == '\n') {
      if (!valid_symbols[NEWLINE]) {
        skip(lexer);
        continue;
      }
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = NEWLINE;
      scanner->indentation_done = false;
      scanner->dedent_pending = false;
      return true;
    }

    if (c == ';' || c == '#') {
      if (!valid_symbols[COMMENT]) {
        return false;
      }
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        advance(lexer);
      }
      lexer->mark_end(lexer);
      lexer->result_symbol = COMMENT;
      return true;
    }

    if (c == '"' && valid_symbols[STRING_START]) {
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = STRING_START;
      push_mode(scanner, MODE_STRING);
      return true;
    }

    return false;
  }
}
