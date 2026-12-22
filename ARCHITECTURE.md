# A game with several views

A position, its move record and the rules of chess are the centre of ChessDuel 64. The same game can be played with a pointer, a terminal keyboard or a typed command. Each is a way to express intent. Legality, promotion and whose turn it is have one authority.

## Time and ownership

A local move takes effect before the artwork catches up. A network move belongs to the server. Pending input is provisional until confirmed, and a premove is checked again against the position that actually arrives. A saved board can recover a position. Only a server can restore a live match.

A replay, a different camera and a clock repaint cannot change the score. A study owns a copy of its starting position. Previewing a line is reversible, and playing from it starts an independent local game. A complete move record can travel as PGN. A shared finish carries the chess position and moves needed to play it, without the player’s private conversation.

## Presentation

One deterministic ink surface serves the terminal and browser. Composition, hit testing and animation use the same board geometry. The terminal transports the pixels. The browser also handles device permissions, audio, accessible text, files and persistence. Presentation time never controls chess time. A hidden window or muted device cannot stall a turn.

## The Vizier

Local controls and legal moves work without a model. Analysis can supply candidates. Language can explain them. A suggested line is data to verify against a specific position before showing it. Changing focus, leaving a study or entering live play can invalidate a response. Speech and remote questions are optional. The ordinary act of playing needs neither.
