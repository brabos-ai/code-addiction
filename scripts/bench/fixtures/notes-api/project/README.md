# notes-api

A small HTTP API that keeps notes in memory. Node built-ins only, no dependencies.

- `GET /notes` lists every note.
- `POST /notes` with a JSON body `{ "title": string, "body"?: string }` creates a note and answers 201 with it.
- `GET /notes/:id` answers one note.

Run it with `npm start` (port 3000, or `PORT`). Run the tests with `npm test`.
