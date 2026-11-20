"""Models the wooden checkers set, bakes its textures, and exports it for the game.

blender -b --python-exit-code 1 --python tools/blender/make-set.py -- src/ui/checkers.glb

One unit is one square. The board's surface is at height 0 and White sits at negative y.
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

OUTPUT = sys.argv[-1]
SQUARE_GAP = 0.012
PIECE_SEGMENTS = 56
# (distance from the board's center, height) from the inner to the outer edge
FRAME_PROFILE = [
    (4.0, -.02), (4.0, .035), (4.03, .06), (4.09, .068), (4.13, .05), (4.17, .068), (4.5, .068),
    (4.57, .05), (4.61, .01), (4.62, -.05), (4.62, -.3), (4.66, -.34), (4.66, -.42),
]
# (radius, height) from the center of the top to the bottom edge
PIECE_PROFILE = [
    (0, .166), (.075, .168), (.11, .172), (.125, .182), (.145, .182), (.16, .172), (.2, .166),
    (.255, .168), (.27, .176), (.285, .194), (.305, .204), (.34, .205), (.372, .2), (.396, .184),
    (.408, .16), (.408, .125), (.399, .116), (.399, .108), (.408, .1), (.408, .05), (.4, .02),
    (.38, .004), (.36, 0),
]

random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.bake.margin = 6


def principled(material):
    return next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')


def wood(name, light, dark, roughness):
    """Wood whose grain runs along u of the "grain" UV map, darkened in the corners."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links

    def noise(stretch_u, stretch_v, scale, detail, distortion=0.0):
        mapping = nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (stretch_u, stretch_v, 1)
        links.new(grain.outputs['UV'], mapping.inputs['Vector'])
        texture = nodes.new('ShaderNodeTexNoise')
        texture.inputs['Scale'].default_value = scale
        texture.inputs['Detail'].default_value = detail
        texture.inputs['Distortion'].default_value = distortion
        links.new(mapping.outputs['Vector'], texture.inputs['Vector'])
        return texture.outputs[0]

    def calc(operation, *values):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for socket, value in zip(node.inputs, values):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return node.outputs[0]

    grain = nodes.new('ShaderNodeUVMap')
    grain.uv_map = 'grain'
    growth = noise(.35, 1.3, 1.6, 3, .4)
    rings = calc('POWER', calc('MULTIPLY', calc('PINGPONG', calc('MULTIPLY', growth, 9.0), .5), 2.0), 1.5)
    fibers = noise(2.5, 70, 1.5, 5)
    pores = calc('GREATER_THAN', noise(4, 120, 1.2, 2), .62)
    tone = noise(.4, .8, 1.3, 2)
    darkness = calc('ADD', calc('ADD', calc('MULTIPLY', rings, .5),
                                calc('MULTIPLY', calc('SUBTRACT', fibers, .5), .9)),
                    calc('MULTIPLY', calc('SUBTRACT', tone, .4), .7))

    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*light, 1)
    ramp.color_ramp.elements[1].color = (*dark, 1)
    links.new(darkness, ramp.inputs[0])

    corners = nodes.new('ShaderNodeAmbientOcclusion')
    corners.inputs['Distance'].default_value = .35
    corners.samples = 8
    shade = calc('MULTIPLY', calc('SUBTRACT', 1.0, calc('MULTIPLY', pores, .22)),
                 calc('ADD', calc('MULTIPLY', corners.outputs['AO'], .75), .25))
    shaded = nodes.new('ShaderNodeVectorMath')
    shaded.operation = 'SCALE'
    links.new(ramp.outputs[0], shaded.inputs[0])
    links.new(shade, shaded.inputs['Scale'])

    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .25
    bump.inputs['Distance'].default_value = .01
    links.new(calc('SUBTRACT', fibers, calc('MULTIPLY', pores, .6)), bump.inputs['Height'])

    surface = principled(material)
    surface.inputs['Roughness'].default_value = roughness
    links.new(shaded.outputs[0], surface.inputs['Base Color'])
    links.new(bump.outputs[0], surface.inputs['Normal'])
    return material


def new_mesh():
    mesh = bmesh.new()
    return mesh, mesh.loops.layers.uv.new('bake'), mesh.loops.layers.uv.new('grain')


def finish(name, mesh, materials):
    data = bpy.data.meshes.new(name)
    mesh.to_mesh(data)
    mesh.free()
    result = bpy.data.objects.new(name, data)
    scene.collection.objects.link(result)
    for material in materials:
        data.materials.append(material)
    return result


def make_top(light, dark):
    """64 tiles with slanted edges, so a fine groove runs between the squares."""
    mesh, bake, grain = new_mesh()
    gap = SQUARE_GAP
    for row in range(8):
        for col in range(8):
            x, y = col - 4, row - 4
            is_dark = (row + col) % 2 == 0
            offset = (random.random() * 50, random.random() * 50)
            outer = [mesh.verts.new((x + a, y + b, -gap)) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
            inner = [mesh.verts.new((x + a, y + b, 0))
                     for a, b in ((gap, gap), (1 - gap, gap), (1 - gap, 1 - gap), (gap, 1 - gap))]
            edges = [[outer[k], outer[(k + 1) % 4], inner[(k + 1) % 4], inner[k]] for k in range(4)]
            for corners in [inner] + edges:
                face = mesh.faces.new(corners)
                face.material_index = int(is_dark)
                for loop in face.loops:
                    point = loop.vert.co
                    loop[bake].uv = ((point.x + 4) / 8, (point.y + 4) / 8)
                    # Dark and light squares have their grain at right angles, as in real inlay.
                    along, across = (point.y, point.x) if is_dark else (point.x, point.y)
                    loop[grain].uv = (along + offset[0], across + offset[1])
    return finish('Top', mesh, [light, dark])


def lengths(profile):
    total = [0]
    for a, b in zip(profile, profile[1:]):
        total.append(total[-1] + math.dist(a, b))
    return total


def make_frame(material):
    """Four rails with mitered corners."""
    mesh, bake, grain = new_mesh()
    across = lengths(FRAME_PROFILE)
    for rail in range(4):
        turn = Matrix.Rotation(rail * math.pi / 2, 3, 'Z')
        rows = [[mesh.verts.new(turn @ Vector((end * width, -width, height)))
                 for end in (-1, 1)] for width, height in FRAME_PROFILE]
        for k in range(len(FRAME_PROFILE) - 1):
            face = mesh.faces.new([rows[k][1], rows[k][0], rows[k + 1][0], rows[k + 1][1]])
            face.smooth = True
            for loop, (row, end) in zip(face.loops, ((k, 1), (k, -1), (k + 1, -1), (k + 1, 1))):
                along = end * FRAME_PROFILE[row][0]
                loop[bake].uv = (.5 + along / 9.4, (rail + .03 + .94 * across[row] / across[-1]) / 4)
                loop[grain].uv = (along + rail * 17, across[row] + rail * 9)
    return finish('Frame', mesh, [material])


def make_piece(name, material):
    """A turned piece. It has no underside, because nobody ever sees it."""
    mesh, bake, grain = new_mesh()
    outward = lengths(PIECE_PROFILE)
    angles = [2 * math.pi * k / PIECE_SEGMENTS for k in range(PIECE_SEGMENTS + 1)]
    center = mesh.verts.new((0, 0, PIECE_PROFILE[0][1]))
    rings = [[center] * PIECE_SEGMENTS] + [
        [mesh.verts.new((radius * math.cos(a), radius * math.sin(a), height)) for a in angles[:-1]]
        for radius, height in PIECE_PROFILE[1:]
    ]
    for i in range(len(rings) - 1):
        for k in range(PIECE_SEGMENTS):
            following = (k + 1) % PIECE_SEGMENTS
            corners = [(rings[i][k], i, k), (rings[i + 1][k], i + 1, k), (rings[i + 1][following], i + 1, k + 1)]
            if i > 0:
                corners.append((rings[i][following], i, k + 1))
            face = mesh.faces.new([vert for vert, _, _ in corners])
            face.smooth = True
            for loop, (vert, ring, step) in zip(face.loops, corners):
                radius = .49 * outward[ring] / outward[-1]
                loop[bake].uv = (.5 + radius * math.cos(angles[step]), .5 + radius * math.sin(angles[step]))
                loop[grain].uv = (vert.co.x * 1.1 + 3, vert.co.y * 1.1 + vert.co.z * .8 + 5)
    return finish(name, mesh, [material])


def make_crown():
    """The emblem that lies in the hollow of a king's upper piece, its base toward the player."""
    mesh = bmesh.new()
    outline = [(-.15, -.105), (.15, -.105), (.15, -.06), (.185, .095), (.085, .015), (0, .14),
               (-.085, .015), (-.185, .095), (-.15, -.06)]
    low = [mesh.verts.new((x, y, .165)) for x, y in outline]
    high = [mesh.verts.new((x * .93, y * .93, .192)) for x, y in outline]
    # Split by hand: automatic triangulation fills one of the notches.
    for corners in ((8, 2, 4), (8, 4, 6), (6, 4, 5), (2, 3, 4), (8, 6, 7), (0, 1, 2), (0, 2, 8)):
        mesh.faces.new([high[k] for k in corners])
    for k in range(len(outline)):
        following = (k + 1) % len(outline)
        mesh.faces.new([low[k], low[following], high[following], high[k]])
    for x, y in ((-.185, .115), (0, .16), (.185, .115)):
        bmesh.ops.create_uvsphere(mesh, u_segments=12, v_segments=8, radius=.026,
                                  matrix=Matrix.Translation((x, y, .182)))
    return finish('Crown', mesh, [bpy.data.materials.new('Metal')])


def bake(target, color_size, normal_size):
    """Replaces the object's node materials with one plain material that uses baked images."""
    bpy.ops.object.select_all(action='DESELECT')
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    target.data.uv_layers['bake'].active = True
    target.data.uv_layers['bake'].active_render = True

    def bake_image(kind, size, samples, **options):
        image = bpy.data.images.new(f'{target.name} {kind}', size, size)
        image.colorspace_settings.name = 'sRGB' if kind == 'color' else 'Non-Color'
        for material in target.data.materials:
            node = material.node_tree.nodes.new('ShaderNodeTexImage')
            node.image = image
            material.node_tree.nodes.active = node
        scene.cycles.samples = samples
        bpy.ops.object.bake(**options)
        image.pack()
        return image

    color = bake_image('color', color_size, 8, type='DIFFUSE', pass_filter={'COLOR'})
    normal = bake_image('normal', normal_size, 4, type='NORMAL')

    roughness = principled(target.data.materials[0]).inputs['Roughness'].default_value
    baked = bpy.data.materials.new(target.name)
    baked.use_nodes = True
    nodes, links = baked.node_tree.nodes, baked.node_tree.links
    surface = principled(baked)
    surface.inputs['Roughness'].default_value = roughness
    color_node = nodes.new('ShaderNodeTexImage')
    color_node.image = color
    links.new(color_node.outputs[0], surface.inputs['Base Color'])
    normal_node = nodes.new('ShaderNodeTexImage')
    normal_node.image = normal
    normal_map = nodes.new('ShaderNodeNormalMap')
    normal_map.uv_map = 'bake'
    links.new(normal_node.outputs[0], normal_map.inputs['Color'])
    links.new(normal_map.outputs[0], surface.inputs['Normal'])
    return baked


top = make_top(wood('Light square', (.66, .40, .17), (.38, .185, .065), .46),
               wood('Dark square', (.085, .030, .013), (.022, .0085, .0045), .46))
frame = make_frame(wood('Frame wood', (.062, .021, .010), (.015, .006, .0035), .42))
light_piece = make_piece('PieceLight', wood('Light piece', (.72, .47, .22), (.46, .25, .095), .42))
dark_piece = make_piece('PieceDark', wood('Dark piece', (.030, .0095, .0055), (.0065, .0028, .002), .36))
crown = make_crown()
# Out of each other's way, or they would darken one another while baking.
for distance, part in ((20, light_piece), (30, dark_piece), (40, crown)):
    part.location.x = distance

sizes = {top: (2048, 1024), frame: (1024, 512), light_piece: (512, 256), dark_piece: (512, 256)}
baked = {part: bake(part, *size) for part, size in sizes.items()}
for part, material in baked.items():
    part.data.materials.clear()
    part.data.materials.append(material)
    for polygon in part.data.polygons:
        polygon.material_index = 0
    part.data.uv_layers.remove(part.data.uv_layers['grain'])
for part in (light_piece, dark_piece, crown):
    part.location.x = 0

bpy.ops.export_scene.gltf(filepath=OUTPUT, export_format='GLB', export_image_format='WEBP', export_image_quality=82)
