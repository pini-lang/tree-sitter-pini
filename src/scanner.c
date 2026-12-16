#include "tree_sitter/parser.h"

// 最小外部扫描器骨架：语法暂不声明外部记号，五个入口留待缩进与块布局扫描实现。
void *tree_sitter_pini_external_scanner_create(void) {
  return NULL;
}

void tree_sitter_pini_external_scanner_destroy(void *payload) {
  (void)payload;
}

unsigned tree_sitter_pini_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_pini_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

bool tree_sitter_pini_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  (void)lexer;
  (void)valid_symbols;
  return false;
}
