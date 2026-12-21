export const depthOfFieldOptions = {
  title: "Depth of field",
  description: "Lens settings for perspective cameras, in world units.",
  options: [
    {
      property: "apertureRadius",
      label: "Aperture radius",
      description:
        "Increase to blur splats in front of and behind the focal plane.",
      min: 0,
      max: 1,
      step: 0.005,
      defaultValue: 0,
      format: (value) => (value === 0 ? "Off" : value.toFixed(3)),
    },
    {
      property: "focusDistance",
      label: "Focus distance",
      description: "Distance straight ahead of the camera that stays sharp.",
      min: 0.1,
      max: 100,
      step: 0.1,
      defaultValue: 10,
      format: (value) => value.toFixed(1),
    },
  ],
};
