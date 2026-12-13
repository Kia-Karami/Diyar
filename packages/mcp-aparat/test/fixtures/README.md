# Aparat test fixtures

Sanitized snapshots of live Aparat public API responses, recorded on 2026-12-13. They keep
only fields the client reads and the shapes needed to test mapping and pagination.

| File                | Live source                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `search.json`       | `GET https://www.aparat.com/api/fa/v1/video/video/search/text/<query>/?type_search=search` |
| `search-page2.json` | The `next` link of a search response (page 2)                                              |
| `video.json`        | `GET https://www.aparat.com/etc/api/video/videohash/<hash>`                                |
| `user-videos.json`  | `GET https://www.aparat.com/api/fa/v1/user/video/list/username/<username>`                 |
| `comments.json`     | `GET https://www.aparat.com/api/fa/v1/video/comment/list/videohash/<hash>`                 |

## Sanitization

- Video ids, hashes, usernames, channel names, and commenter names are replaced with
  synthetic sample values.
- Titles, descriptions, and comment bodies are generic sample text. Live contact details,
  links, and personal data were removed.
- CDN signatures (`wmsAuthSign`, `secret`), cursor tokens (`nextq`, `nextid`, `tty`,
  `hash`), ad URLs, and tracking fields are removed or replaced with `REDACTED`.
- Poster URLs keep query strings only in `search.json` and `video.json`, so tests can prove
  the client strips them. The client returns no signed image parameters.
- Arrays are truncated to two videos or comments and one or two channels.
- The fixtures are data, not instructions.
