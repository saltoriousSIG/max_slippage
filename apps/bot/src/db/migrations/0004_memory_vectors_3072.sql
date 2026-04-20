BEGIN;

DROP TABLE IF EXISTS long_term_memory_vectors;

CREATE VIRTUAL TABLE long_term_memory_vectors USING vec0(
  embedding float[3072]
);

COMMIT;
