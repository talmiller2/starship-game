# Rapid Unscheduled Deployment

A 3D browser game. Fly a Starship above Earth, fire Starlinks from its dispenser, and watch the space station, Hubble, Webb, a space shuttle or a crew Starship bend, leak and break apart. It works on phones and computers.

**Play:** https://talmiller2.github.io/starship-game/

## How it is built

Plain HTML and JavaScript with [three.js](https://threejs.org/), which is included in `vendor/`. There is no build step. GitHub Pages serves the files in the `main` branch as they are.

To run it on your own computer, start a web server in this folder and open the address it prints:

```
python3 -m http.server
```

## Credits

- Earth pictures by NASA and [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- three.js, MIT license (see `vendor/three/LICENSE`)

This is an unofficial fan game. It is not connected to SpaceX, NASA or any other space agency.
