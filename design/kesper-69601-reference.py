"""Reference model of the Kesper 69601 pine box, based on the product photos.

Closed outer envelope: 390 x 290 x 230 mm. Dimensions not published by the
manufacturer (board sections, handle cutouts and lid construction) are editable
estimates and must be measured on the purchased box before fitting decorations.
Product source: https://shop.kesper.com/de/aufbewahrungskiste-kiefer-fsc/item-1-14668-250.html
"""

import build123d as bd
from cad import model


OUTER_LENGTH = 390.0
OUTER_WIDTH = 290.0
OUTER_HEIGHT = 230.0

# The catalog dimensions are the complete outer envelope. The lid and body have
# the same plan dimensions; the product photos show no lid overhang.
BODY_LENGTH = OUTER_LENGTH
BODY_WIDTH = OUTER_WIDTH
BODY_HEIGHT = 190.0
LID_DEPTH = 290.0
LID_BACKING_THICKNESS = 30.0
LID_FACE_THICKNESS = OUTER_HEIGHT - BODY_HEIGHT - LID_BACKING_THICKNESS
BOARD = model.param("board_thickness", 10.0, min=7.0, max=14.0, unit="mm")
BOTTOM = model.param("bottom_thickness", 8.0, min=5.0, max=12.0, unit="mm")
HANDLE_LENGTH = model.param("handle_length", 96.0, min=75.0, max=120.0, unit="mm")
HANDLE_HEIGHT = model.param("handle_height", 30.0, min=20.0, max=40.0, unit="mm")
HANDLE_CENTER_Z = model.param("handle_center_z", 100.0, min=75.0, max=125.0, unit="mm")
LID_OPEN_ANGLE = 90.0


def centered_box(x, y, z, size_x, size_y, size_z, name, color):
    part = bd.Pos(x, y, z) * bd.Box(size_x, size_y, size_z)
    part.label = name
    part.color = color
    return part


def capsule_slot_tool(x, center_z):
    """Rounded oblong cutter through a short end wall; slot length runs in Y."""
    cutter_depth = BOARD + 4.0
    end_radius = HANDLE_HEIGHT / 2.0
    straight = HANDLE_LENGTH - HANDLE_HEIGHT
    tool = centered_box(x, 0, center_z, cutter_depth, straight, HANDLE_HEIGHT,
                        "handle-slot-straight", "#ffffff")
    for y in (-straight / 2.0, straight / 2.0):
        cap = bd.Pos(x, y, center_z) * bd.Rot(0, 90, 0) * bd.Cylinder(
            end_radius,
            cutter_depth,
            align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER),
        )
        tool = tool + cap
    return tool


def pine_box_body():
    """Five separate timber boards with rounded-end carry openings."""
    wood = "#d8b98a"
    wall_height = BODY_HEIGHT - BOTTOM
    long_length = BODY_LENGTH - 2 * BOARD
    end_width = BODY_WIDTH - 2 * BOARD

    bottom = centered_box(0, 0, BOTTOM / 2, BODY_LENGTH, BODY_WIDTH, BOTTOM,
                          "box-bottom", wood)
    front = centered_box(0, -BODY_WIDTH / 2 + BOARD / 2,
                         BOTTOM + wall_height / 2, long_length, BOARD,
                         wall_height, "front-long-wall", wood)
    back = centered_box(0, BODY_WIDTH / 2 - BOARD / 2,
                        BOTTOM + wall_height / 2, long_length, BOARD,
                        wall_height, "rear-long-wall", wood)

    end_x = BODY_LENGTH / 2 - BOARD / 2
    end_z = BOTTOM + wall_height / 2
    left = centered_box(-end_x, 0, end_z, BOARD, end_width, wall_height,
                        "left-end-wall", wood)
    right = centered_box(end_x, 0, end_z, BOARD, end_width, wall_height,
                         "right-end-wall", wood)
    left -= capsule_slot_tool(-end_x, HANDLE_CENTER_Z)
    right -= capsule_slot_tool(end_x, HANDLE_CENTER_Z)

    body = bd.Compound(children=[bottom, front, back, left, right], label="pine box body")
    body.color = wood
    return body


def lid_local():
    """Flat rectangular lid with a backing and a framed inset face."""
    wood = "#d8b98a"
    L = OUTER_LENGTH
    W = LID_DEPTH
    t = BOARD
    x_edge = L / 2 - t / 2
    back_y = -t / 2
    front_y = -W + t / 2
    face_y = -W / 2

    # In local coordinates the hinge edge is y=0; the lid extends toward -Y.
    backing = centered_box(0, face_y, LID_BACKING_THICKNESS / 2,
                           L, W, LID_BACKING_THICKNESS,
                           "lid-backing", wood)
    face_parts = [
        centered_box(0, face_y, LID_BACKING_THICKNESS + LID_FACE_THICKNESS / 2,
                     L - 2 * t, W - 2 * t, LID_FACE_THICKNESS,
                     "lid-inset-panel", wood),
        centered_box(0, back_y, LID_BACKING_THICKNESS + LID_FACE_THICKNESS / 2,
                     L, t, LID_FACE_THICKNESS, "lid-back-frame", wood),
        centered_box(0, front_y, LID_BACKING_THICKNESS + LID_FACE_THICKNESS / 2,
                     L, t, LID_FACE_THICKNESS, "lid-front-frame", wood),
        centered_box(-x_edge, face_y, LID_BACKING_THICKNESS + LID_FACE_THICKNESS / 2,
                     t, W - 2 * t, LID_FACE_THICKNESS, "lid-left-frame", wood),
        centered_box(x_edge, face_y, LID_BACKING_THICKNESS + LID_FACE_THICKNESS / 2,
                     t, W - 2 * t, LID_FACE_THICKNESS, "lid-right-frame", wood),
    ]
    return bd.Compound(children=[backing] + face_parts, label="flat framed lid")


@model(name="kesper_69601_reference")
def kesper_box():
    """Open reference assembly, no parts here are intended for printing."""
    assert BODY_HEIGHT + LID_BACKING_THICKNESS + LID_FACE_THICKNESS == OUTER_HEIGHT
    assert BODY_LENGTH == OUTER_LENGTH and BODY_WIDTH == OUTER_WIDTH
    box = pine_box_body()
    local = lid_local()
    # Rotate about the rear hinge edge, then place it at the box's rear top.
    lid = (bd.Pos(0, BODY_WIDTH / 2, BODY_HEIGHT)
           * bd.Rot(-LID_OPEN_ANGLE, 0, 0) * local)
    assembly = bd.Compound(children=[box, lid], label="Kesper 69601 open reference")
    return assembly


@model(name="kesper_69601_closed_envelope")
def kesper_box_closed():
    """Closed pose used to verify the manufacturer's complete outer envelope."""
    box = pine_box_body()
    lid = bd.Pos(0, LID_DEPTH / 2, BODY_HEIGHT) * lid_local()
    assembly = bd.Compound(children=[box, lid], label="Kesper 69601 closed reference")
    bounds = assembly.bounding_box().size
    assert abs(bounds.X - OUTER_LENGTH) < 0.01
    assert abs(bounds.Y - OUTER_WIDTH) < 0.01
    assert abs(bounds.Z - OUTER_HEIGHT) < 0.01
    return assembly


if __name__ == "__main__":
    kesper_box()
    kesper_box_closed()
