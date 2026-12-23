import json
import os
import struct
import bpy
from mathutils import Matrix

BLEND_PATH = r"C:\Users\adity\.gemini\antigravity\brain\2993b953-843d-4c2b-9718-ef719f704034\.user_uploaded\media_1796908195273_cd9e0520.blend"
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "www", "assets", "chars"))

# Game limb IDs matching creatures.js L enum
L_BODY = 0
L_THIGH_L = 1
L_THIGH_R = 2
L_ARM_L = 3
L_ARM_R = 4
L_UPPER = 6
L_SHIN_L = 7
L_SHIN_R = 8
L_FORE_L = 9
L_FORE_R = 10
L_HEAD = 11
L_SKIRT = 13

# 17 game PEOPLE slots mapped to best matching Blender collections
CAST_MAP = {
    "man": "07 Office guy",
    "man2": "36 Cab driver",
    "tee": "43 Cricket fan",
    "kurta": "10 Kurta uncle",
    "turban": "11 Sikh gentleman",
    "turban2": "54 Village elder",
    "elder": "31 Veshti uncle",
    "woman": "09 Saree auntie",
    "salwar": "32 Punjabi kudi",
    "girl": "12 Teen girl",
    "worker": "05 Cleaner",
    "rider": "27 Skater",
    "traveller": "14 Tourist",
    "backpacker": "06 College student",
    "travellerW": "22 Young mom",
    "kid": "56 Kid 1",
    "kidG": "57 Kid 2",
}

LO_SKIP_PARTS = {"kurtaButtons", "earrings", "goldChain", "lenses", "badge", "glasses"}
SKIRT_PARTS = {"kurta", "longskirt", "skirt"}


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def to_game(v):
    # Blender (-Y forward, +X left, +Z up) -> Game (+X forward, +Y up, -Z left)
    return (-v[1], v[2], -v[0])


def sample_image_linear(img_pixels, w, h, u, v):
    if w <= 0 or h <= 0:
        return (1.0, 1.0, 1.0)
    u = u % 1.0
    v = v % 1.0
    ix = max(0, min(w - 1, int(u * w)))
    iy = max(0, min(h - 1, int(v * h)))
    idx = (iy * w + ix) * 4
    return (
        srgb_to_linear(img_pixels[idx]),
        srgb_to_linear(img_pixels[idx + 1]),
        srgb_to_linear(img_pixels[idx + 2]),
    )


def get_mat_mix_color(mat):
    if not mat or not mat.node_tree:
        return (1.0, 1.0, 1.0)
    n = mat.node_tree.nodes.get("Mix.001")
    if n and len(n.inputs) > 7 and hasattr(n.inputs[7], "default_value"):
        dv = n.inputs[7].default_value
        return (float(dv[0]), float(dv[1]), float(dv[2]))
    return (1.0, 1.0, 1.0)


def build_faces_atlas(out_path):
    img = bpy.data.images.get("lp_faces.png")
    if not img:
        raise RuntimeError("Missing lp_faces.png in blend")
    img.reload()
    w, h = img.size
    px = list(img.pixels[:])
    # Fill rightmost column (u in [0.875, 1.0]) with opaque pure white
    # so all non-face triangles sample (1, 1, 1, 1) from the same atlas texture.
    x0 = (w * 7) // 8
    for y in range(h):
        base = y * w * 4
        for x in range(x0, w):
            i = base + x * 4
            px[i] = 1.0
            px[i + 1] = 1.0
            px[i + 2] = 1.0
            px[i + 3] = 1.0
    copy = bpy.data.images.new("chars_faces_out", width=w, height=h, alpha=True)
    copy.pixels.foreach_set(px)
    copy.filepath_raw = out_path
    copy.file_format = "PNG"
    copy.save()
    bpy.data.images.remove(copy)


def detect_character_hexes(meshes):
    skin_hex = None
    top_hex = None
    for m in meshes:
        for ms in m.material_slots:
            if not ms.material:
                continue
            mn = ms.material.name
            if mn.startswith("skin.") and "." in mn:
                skin_hex = mn.split(".", 1)[1]
            elif mn.startswith("top.") and "." in mn:
                top_hex = mn.split(".", 1)[1]
    return skin_hex, top_hex


def classify_zone(kind, part_name, mat_name, skin_hex, top_hex):
    # Returns 0=baked, 1=shirt, 2=lower, 3=skin, 4=hair, 5=acc
    if not mat_name:
        return 0
    if mat_name.startswith("face."):
        return 0
    prefix = mat_name.split(".", 1)[0]
    suffix = mat_name.split(".", 1)[1] if "." in mat_name else ""

    if prefix in ("shoes", "sole", "metal", "acc", "lens", "tint_cap", "tint_bag"):
        return 0
    if part_name in ("cap", "fedora", "backpack", "crossbag", "headphones", "glasses", "lenses", "badge", "earrings", "goldChain", "kurtaButtons"):
        return 0
    if prefix in ("skin", "lips"):
        return 3
    if prefix == "hair":
        return 4
    if prefix in ("top", "garment_shirtcollar", "garment_kurta", "garment_hoodie"):
        return 1
    if prefix == "garment_jacket":
        return 0 if kind == "turban" else 1
    if prefix in ("garment_longskirt", "garment_skirt"):
        return 2
    if prefix in ("garment_sash", "tint_scarf"):
        return 5
    if prefix == "tint_hat":
        return 5 if part_name == "turban" else 0
    if prefix == "forearm":
        if suffix == skin_hex or suffix != top_hex:
            return 3
        return 1
    if prefix in ("pelvis", "thigh", "shin", "knee"):
        if suffix == skin_hex and prefix in ("knee", "shin"):
            return 3
        return 2
    if prefix == "accent":
        return 0 if suffix in ("2a1e16", "161616", "2a2622") else 1
    return 0


def bone_to_limb(bone_name, bz, part_name, bones_g):
    hips_y = bones_g.get("hips", (0.0, 0.95, 0.0))[1]
    th_y = bones_g.get("thL", (0.0, 0.92, 0.0))[1]
    waist = (0.0, 1.0, 0.0)
    z0 = (0.0, 0.0, 0.0, 1.0)

    if part_name in SKIRT_PARTS and bz < hips_y + 0.01:
        return L_SKIRT, (0.0, th_y, 0.0), z0

    if bone_name == "hips":
        if bz > 1.005:
            return L_UPPER, waist, z0
        return L_BODY, (0.0, 0.0, 0.0), z0
    if bone_name in ("spine", "chest"):
        return L_UPPER, waist, z0
    if bone_name in ("neck", "head"):
        return L_HEAD, bones_g["neck"], z0
    if bone_name == "shL":
        return L_ARM_L, bones_g["shL"], z0
    if bone_name in ("elL", "haL", "fiL", "tbL"):
        sh = bones_g["shL"]
        return L_FORE_L, bones_g["elL"], (sh[0], sh[1], sh[2], 1.0)
    if bone_name == "shR":
        return L_ARM_R, bones_g["shR"], z0
    if bone_name in ("elR", "haR", "fiR", "tbR"):
        sh = bones_g["shR"]
        return L_FORE_R, bones_g["elR"], (sh[0], sh[1], sh[2], 1.0)
    if bone_name == "thL":
        return L_THIGH_L, bones_g["thL"], z0
    if bone_name in ("knL", "ftL", "toL"):
        th = bones_g["thL"]
        return L_SHIN_L, bones_g["knL"], (th[0], th[1], th[2], 1.0)
    if bone_name == "thR":
        return L_THIGH_R, bones_g["thR"], z0
    if bone_name in ("knR", "ftR", "toR"):
        th = bones_g["thR"]
        return L_SHIN_R, bones_g["knR"], (th[0], th[1], th[2], 1.0)
    return L_BODY, (0.0, 0.0, 0.0), z0


def eval_mesh_copy(obj, lo):
    if not lo or len(obj.data.polygons) <= 100:
        return obj.data, False
    dup = obj.copy()
    dup.data = obj.data.copy()
    bpy.context.collection.objects.link(dup)
    mod = dup.modifiers.new("DecimateLOD", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = 0.45
    mod.use_collapse_triangulate = True
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = dup.evaluated_get(deps)
    me = bpy.data.meshes.new_from_object(eval_obj)
    bpy.data.objects.remove(dup, do_unlink=True)
    return me, True


def clamp_i16(v):
    return max(-32767, min(32767, int(round(v))))


def clamp_i8(v):
    return max(-127, min(127, int(round(v))))


def export_character(kind, col_name, atlas_pixels, aw, ah, lo=False):
    col = bpy.data.collections.get(col_name)
    if not col:
        raise RuntimeError(f"Collection not found: {col_name}")

    arms = [o for o in col.objects if o.type == "ARMATURE"]
    meshes = [o for o in col.objects if o.type == "MESH"]
    arm = arms[0]
    skin_hex, top_hex = detect_character_hexes(meshes)

    sx = arm.scale.x if abs(arm.scale.x) > 1e-4 else 1.0
    sy = arm.scale.y if abs(arm.scale.y) > 1e-4 else 1.0
    sz = arm.scale.z if abs(arm.scale.z) > 1e-4 else 1.0
    inv_arm = Matrix.Diagonal((1.0 / sx, 1.0 / sy, 1.0 / sz, 1.0)) @ Matrix.Translation(-arm.location)

    bones_g = {}
    for b in arm.data.bones:
        bones_g[b.name] = to_game((b.head_local.x, b.head_local.y, b.head_local.z))

    vmap = {}
    pos_l, norm_l, uv_l, col_l, lz_l, piv_l, j2_l, idx_l = [], [], [], [], [], [], [], []
    zone_counts = [0, 0, 0, 0, 0, 0]

    def add_vert(p, n, uv, c, limb, zone, piv, j2):
        pq = (clamp_i16(p[0] * 4000), clamp_i16(p[1] * 4000), clamp_i16(p[2] * 4000))
        nq = (clamp_i8(n[0] * 127), clamp_i8(n[1] * 127), clamp_i8(n[2] * 127))
        uq = (
            max(0, min(65535, int(round(max(0.0, min(1.0, uv[0])) * 65535)))),
            max(0, min(65535, int(round(max(0.0, min(1.0, uv[1])) * 65535)))),
        )
        cq = (
            max(0, min(255, int(round(max(0.0, min(1.0, c[0])) * 255)))),
            max(0, min(255, int(round(max(0.0, min(1.0, c[1])) * 255)))),
            max(0, min(255, int(round(max(0.0, min(1.0, c[2])) * 255)))),
        )
        pvq = (clamp_i16(piv[0] * 4000), clamp_i16(piv[1] * 4000), clamp_i16(piv[2] * 4000))
        j2q = (clamp_i16(j2[0] * 4000), clamp_i16(j2[1] * 4000), clamp_i16(j2[2] * 4000), clamp_i16(j2[3]))
        key = (pq, nq, uq, cq, limb, zone, pvq, j2q)
        vi = vmap.get(key)
        if vi is not None:
            return vi
        vi = len(pos_l) // 3
        vmap[key] = vi
        pos_l.extend(pq)
        norm_l.extend(nq)
        uv_l.extend(uq)
        col_l.extend(cq)
        lz_l.extend((limb, zone))
        piv_l.extend(pvq)
        j2_l.extend(j2q)
        return vi

    for obj in meshes:
        part_name = obj.name.split(" · ")[0].split(".")[0]
        if lo and part_name in LO_SKIP_PARTS:
            continue

        rel_m = inv_arm @ obj.matrix_world
        norm_m = rel_m.to_3x3().inverted_safe().transposed()
        vg_names = [g.name for g in obj.vertex_groups]

        me, created = eval_mesh_copy(obj, lo)
        try:
            me.calc_loop_triangles()
            uv_layer = me.uv_layers.active
            col_attr = me.color_attributes[0] if me.color_attributes else None
            mat_slots = [s.material for s in obj.material_slots]

            vert_limb = []
            vert_pos_b = []
            for v in me.vertices:
                vb = rel_m @ v.co
                vert_pos_b.append(vb)
                if v.groups:
                    best = max(v.groups, key=lambda g: g.weight)
                    bn = vg_names[best.group] if best.group < len(vg_names) else "hips"
                else:
                    bn = "hips"
                vert_limb.append(bone_to_limb(bn, vb.z, part_name, bones_g))

            for tri in me.loop_triangles:
                poly = me.polygons[tri.polygon_index]
                mat = mat_slots[poly.material_index] if poly.material_index < len(mat_slots) else None
                mname = mat.name if mat else ""
                if mname == "lens.clear":
                    continue

                zone = classify_zone(kind, part_name, mname, skin_hex, top_hex)
                zone_counts[zone] += 1
                is_face = mname.startswith("face.")
                mc = get_mat_mix_color(mat)
                is_dark_lens = mname == "lens.dark"
                is_lips = mname.startswith("lips.")

                for li in tri.loops:
                    loop = me.loops[li]
                    vi_src = loop.vertex_index
                    vb = vert_pos_b[vi_src]
                    p_g = to_game((vb.x, vb.y, vb.z))
                    nb = (norm_m @ loop.normal).normalized()
                    n_g = to_game((nb.x, nb.y, nb.z))

                    raw_uv = uv_layer.data[li].uv if uv_layer else (0.03, 0.97)
                    out_uv = (float(raw_uv[0]), float(raw_uv[1])) if is_face else (0.9375, 0.5)

                    ao_raw = col_attr.data[li].color[:3] if (col_attr and col_attr.domain == "CORNER") else (col_attr.data[vi_src].color[:3] if col_attr else (1.0, 1.0, 1.0))
                    ao_avg = (ao_raw[0] + ao_raw[1] + ao_raw[2]) / 3.0
                    ao = max(0.76, min(1.0, 0.78 + 0.22 * ((ao_avg - 0.61) / 0.39)))

                    if is_face:
                        c = (1.0, 1.0, 1.0)
                    elif zone == 0:
                        if is_dark_lens:
                            c = (0.04, 0.05, 0.07)
                        else:
                            tex = sample_image_linear(atlas_pixels, aw, ah, raw_uv[0], raw_uv[1])
                            c = (tex[0] * mc[0] * ao, tex[1] * mc[1] * ao, tex[2] * mc[2] * ao)
                    elif is_lips:
                        c = (0.82 * ao, 0.62 * ao, 0.60 * ao)
                    else:
                        c = (ao, ao, ao)

                    limb, piv, j2 = vert_limb[vi_src]
                    idx_l.append(add_vert(p_g, n_g, out_uv, c, limb, zone, piv, j2))
        finally:
            if created:
                bpy.data.meshes.remove(me)

    return {
        "nv": len(pos_l) // 3,
        "ni": len(idx_l),
        "zones": zone_counts,
        "p": struct.pack(f"<{len(pos_l)}h", *pos_l),
        "n": struct.pack(f"<{len(norm_l)}b", *norm_l),
        "uv": struct.pack(f"<{len(uv_l)}H", *uv_l),
        "c": struct.pack(f"<{len(col_l)}B", *col_l),
        "lz": struct.pack(f"<{len(lz_l)}B", *lz_l),
        "pv": struct.pack(f"<{len(piv_l)}h", *piv_l),
        "j2": struct.pack(f"<{len(j2_l)}h", *j2_l),
        "i": struct.pack(f"<{len(idx_l)}H", *idx_l),
    }


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=BLEND_PATH)

    atlas_img = bpy.data.images.get("lp_atlas") or bpy.data.images.get("lp_atlas_char.jpg")
    atlas_img.reload()
    aw, ah = atlas_img.size
    atlas_pixels = list(atlas_img.pixels[:])

    faces_out = os.path.join(OUT_DIR, "chars_faces.png")
    build_faces_atlas(faces_out)

    bin_chunks = bytearray()

    def append_chunk(b):
        off = len(bin_chunks)
        bin_chunks.extend(b)
        pad = (4 - (len(bin_chunks) & 3)) & 3
        if pad:
            bin_chunks.extend(b"\x00" * pad)
        return off

    manifest = {"atlas": "assets/chars/chars_faces.png", "bin": "assets/chars/blender-chars.bin", "posScale": 4000, "chars": {}}
    for kind, col_name in CAST_MAP.items():
        manifest["chars"][kind] = {}
        for lod_key, lo in (("hi", False), ("lo", True)):
            d = export_character(kind, col_name, atlas_pixels, aw, ah, lo=lo)
            manifest["chars"][kind][lod_key] = {
                "nv": d["nv"],
                "ni": d["ni"],
                "p": append_chunk(d["p"]),
                "n": append_chunk(d["n"]),
                "uv": append_chunk(d["uv"]),
                "c": append_chunk(d["c"]),
                "lz": append_chunk(d["lz"]),
                "pv": append_chunk(d["pv"]),
                "j2": append_chunk(d["j2"]),
                "i": append_chunk(d["i"]),
            }
            if not lo:
                print(f"{kind:11s} ({col_name:18s}): {d['nv']:4d}v {d['ni']//3:4d}t zones(bk/tp/lw/sk/hr/ac)={d['zones']}")

    bin_out = os.path.join(OUT_DIR, "blender-chars.bin")
    with open(bin_out, "wb") as f:
        f.write(bin_chunks)
    json_out = os.path.join(OUT_DIR, "blender-chars.json")
    with open(json_out, "w", encoding="utf-8") as f:
        json.dump(manifest, f, separators=(",", ":"))
    print(f"Saved {bin_out} ({len(bin_chunks)//1024} KB), {json_out} ({os.path.getsize(json_out)//1024} KB), {faces_out} ({os.path.getsize(faces_out)//1024} KB)")


if __name__ == "__main__":
    main()
