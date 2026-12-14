precision highp float;
precision highp int;

in vec3 position;
uniform highp sampler2D depths;
uniform int pickPointCount;
uniform int pickRank;
out vec2 trial;

uint depthKey(ivec2 uv) {
    uvec4 bytes = uvec4(texelFetch(depths, uv, 0) * 255.0 + 0.5);
    return (bytes.x << 24u) | (bytes.y << 16u) | (bytes.z << 8u) | bytes.w;
}

void main() {
    int row = gl_InstanceID;
    int first = int(position.z) * 4;
    float x = 0.0;
    if (first >= 0) {
        ivec4 lanes = first + ivec4(0, 1, 2, 3);
        uvec4 depth;
        for (int j = 0; j < 4; j++) depth[j] = depthKey(ivec2(lanes[j], row));
        ivec4 rank = ivec4(1);
        for (int i = 0; i < GSL_PICK_TRIALS; i++) {
            uint other = depthKey(ivec2(i, row));
            uvec4 strict = uvec4(lessThanEqual(lanes, ivec4(i)));
            rank += ivec4(lessThanEqual(depth + strict, uvec4(other)));
        }
        for (int j = 0; j < 4; j++) {
            if (rank[j] == pickRank) x = 2.0 * float(lanes[j]) + 1.0;
        }
    }

    trial = vec2(x, float(row) + 0.5);
    float y = (2.0 * float(row) + 0.5 + min(x, 1.0)) / float(pickPointCount) - 1.0;
    gl_Position = vec4(position.x, y, 0.0, 1.0);
}
