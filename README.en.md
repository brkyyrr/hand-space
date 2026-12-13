# Hand Space

Play music in the air with your bare hands. No headset or special hardware: just a browser and any camera.

*[Türkçe](README.md)*

![Thin hand skeletons and floating spheres drawn over a camera image](docs/demo.gif)

## Inspiration

This project was inspired by **HAND / SPACE / OSC** by **Ewan Qian**:

- Repo: [ewanqian/performable-music](https://github.com/ewanqian/performable-music) ([relevant folder](https://github.com/ewanqian/performable-music/tree/main/spatial-playground/hand-osc-lab))
- Live page: [HAND / SPACE / OSC](https://ewanqian.github.io/performable-music/spatial-playground/hand-osc-lab/)

The thin hand skeleton, the joint axes and the three floating spheres come from that work, which runs on headsets such as Meta Quest through WebXR. Hand Space tries the same idea with an ordinary camera. Its code was written from scratch, with none copied from the original repo. The two projects are not affiliated.

## How to play

| Gesture | Sound |
|---|---|
| Put your index finger inside a sphere | Plays a chord or a bell |
| Pinch thumb and index finger | Sustains a sound; raise your hand for higher notes, move right for a brighter tone |
| Move faster | Drums and bass build up in the rhythmic styles |
| Stop | Drums fall silent |

There are four styles: **bell** (çan), **electro** (elektro), **electro + beat** (elektro + ritim, 124 BPM) and **techno** (tekno, 132 BPM). The interface is in Turkish.

## Run it

You need [Python 3](https://www.python.org/downloads/) and Chrome. There are no packages to install.

Without Git: choose **Code > Download ZIP** at the top of this page, extract it and run `python serve.py` in that folder.

```
git clone https://github.com/brkyyrr/hand-space.git
cd hand-space
python serve.py
```

The page opens at `http://localhost:8765`. Press **Kamerayı aç** to start the camera.

Shortcuts: `T` sound style, `A` camera angle (facing you / eye level), `R` realign spheres, `B` wide / square, `S` sound, `K` dimming, `V` record video.

## Privacy

Camera images are processed on your device and never sent anywhere. The page only downloads the hand tracking library (jsDelivr) and its model (Google), so it needs internet access when it loads.

## Limits

- Depth is estimated from a single camera, so it is less precise than a headset.
- The spheres are fixed to the camera, not to the room.
- The skeleton can drop out briefly during fast motion or near the edge of the frame.

## License

The code in this repo is [MIT](LICENSE) licensed. MediaPipe is licensed under Apache 2.0 and downloaded separately. Rights to the original work belong to its author.
