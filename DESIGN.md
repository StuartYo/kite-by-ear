# Design notes

The player may not see the screen, so sound and words carry everything. The screen is for people watching.

## Colour
| Token | Value | Meaning |
|---|---|---|
| ink | #0d141c | page |
| surface | #151f2a | cards, stage |
| line | #2a3848 | borders, guides |
| text | #efe8da | body text |
| muted | #a3aebb | labels |
| amber | #f2b64f | you: your breathing line, the kite, the main button |
| teal | #6fcfc4 | the wind, the sweet spot |
| coral | #f2876b | problems only |
| blue | #8aa6f2 | the kite drawing on the start screen only |

Amber and teal mean the same thing everywhere: amber is the player, teal is the game. The start-screen kite uses all four colours as an illustration; it is hidden once the game starts.

Only the main action is a filled button. Every other button is an outline.

## Type
IBM Plex Sans 400/500/600, Plex Mono for numbers. Sizes 13 / 15 / 18 / 40; button text is never under 14.

## Sound
| Sound | Meaning |
|---|---|
| short triangle beep, panned | which way to move; higher = up, faster = closer |
| two-note chime | in place |
| low hum + soft noise | the wind; pitch is the gust |
| sine whistle | your chest; snaps to the hum when you are with the wind |
| bell | caught the top of a gust |
| soft low tick | missed it |

Speech ducks the game sounds. `V` turns speech off for screen reader users; captions keep updating.

## Faces
Nothing on screen draws a face. Framing is a dot and a ring. The start-screen kite is triangles and lines.
