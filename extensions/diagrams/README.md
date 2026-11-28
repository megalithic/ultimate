Draws fenced `mermaid` blocks in Markdown (messages, cards, question previews and the Reader) as SVG charts with
`pele/lazy`. Charts use sanitized SVG without images, links, icons or math resolvers. Wide and narrow layouts adapt
to the container; charts scroll horizontally rather than shrinking below their natural size. Each chart is named
by the nearest preceding heading, or “Diagram”.

While Pele loads, and for diagrams it cannot draw, `lovely-mermaid` provides Unicode box-drawing text. A block
that is still streaming, or one neither renderer can draw, keeps the highlighted source.
