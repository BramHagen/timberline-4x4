#!/bin/sh
# Builds the five vehicle models. Needs Blender 4.4: BLENDER=/path/to/blender sh tools/vehicles/build.sh
cd "$(dirname "$0")" || exit 1
for car in warden meridian drover kestrel original; do
  "${BLENDER:-blender}" --background --factory-startup --python $car.py -- "$(pwd)/../../public/models/$car.glb" none &
done
wait
