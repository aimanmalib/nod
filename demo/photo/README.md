# Test photo

`ac-leak.jpg` is a drawing (source: `ac-leak.svg`) of a leaking wall air conditioner. No real room, person or brand is in it. It is
sent once to the live agent to see whether a guest's photo becomes a request (`kipps/agent.md`, «Photos»; D134).

Build it again: `node -e 'require("sharp")("demo/photo/ac-leak.svg").jpeg({quality:88}).toFile("demo/photo/ac-leak.jpg")'`
