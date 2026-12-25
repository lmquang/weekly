CREATE TABLE IF NOT EXISTS post_reactions (
  slug TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (slug, voter_hash)
);

CREATE INDEX IF NOT EXISTS post_reactions_slug_reaction ON post_reactions (slug, reaction);
CREATE INDEX IF NOT EXISTS post_reactions_slug_ip ON post_reactions (slug, ip_hash);
CREATE INDEX IF NOT EXISTS post_reactions_ip_updated ON post_reactions (ip_hash, updated_at);
