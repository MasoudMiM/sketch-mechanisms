# Sketch Mechanisms — test note

Four-bar linkage (with coupler trace):
```mechanism
type: fourbar
caption: four-bar linkage
```

Slider-crank, faster:
```mechanism
type: slidercrank
speed: 1.5
```

Gear pair:
```mechanism
type: gears
teeth1: 16
teeth2: 10
```

Cam + follower:
```mechanism
type: cam
```

Pendulum, large angle (RK4):
```mechanism
type: pendulum
theta0: 80
caption: large-angle pendulum
```

Spring-mass with lively strokes:
```mechanism
type: spring
shimmer: 1
```

Bad input (should show a friendly error, not crash):
```mechanism
type: banana
```

Internal / ring gear:
```mechanism
type: gears
teeth1: 9
teeth2: 22
internal: true
```

Cam with dwell + cycloidal profile:
```mechanism
type: cam
dwell: 0.4
profile: cycloidal
```

Slider-crank tracing an offset rod point, recolored, no trace hidden:
```mechanism
type: slidercrank
rod_point: [0.3, 0.6]
accent: "#e64980"
```

Damped pendulum:
```mechanism
type: pendulum
theta0: 80
damping: 0.12
```
