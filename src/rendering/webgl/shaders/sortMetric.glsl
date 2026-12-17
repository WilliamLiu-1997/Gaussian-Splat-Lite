float splatSortMetric(vec3 center, vec3 direction, bool radial) {
    float depth = dot(center, direction);
    if (!radial) return depth;

    // Normalize before length to avoid losing a bit on axis-aligned distances.
    vec3 axes = abs(center);
    float largest = max(max(axes.x, axes.y), axes.z);
    float radius = largest == 0.0 ? 0.0 : length(center / largest) * largest;
    // A distance has a spare sign bit. Carry the cutoff through seed packing.
    return depth <= -10.0 ? -radius : radius;
}
