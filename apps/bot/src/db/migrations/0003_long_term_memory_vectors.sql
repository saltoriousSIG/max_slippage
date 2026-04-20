BEGIN;

CREATE VIRTUAL TABLE IF NOT EXISTS long_term_memory_vectors USING vec0(
  embedding float[256]
);

COMMIT;
