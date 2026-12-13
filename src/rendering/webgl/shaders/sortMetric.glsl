float splatSortMetric(vec3 center, vec3 direction, bool radial) {
    if (!radial) return dot(center, direction);

    // Normalize before length to avoid losing a bit on axis-aligned distances.
    vec3 axes = abs(center);
    float largest = max(max(axes.x, axes.y), axes.z);
    return largest == 0.0 ? 0.0 : length(center / largest) * largest;
}
