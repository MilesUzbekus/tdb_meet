# -*- coding: utf-8 -*-
from odoo import fields, models


class DiscussChannel(models.Model):
    _inherit = "discuss.channel"

    tdb_guest_viewer_only = fields.Boolean(
        string="Гости — только зрители",
        default=False,
        help="Гости, вошедшие по ссылке-приглашению, не могут включать "
             "микрофон, камеру и демонстрацию экрана: только смотрят и слушают.",
    )

    def _channel_basic_info(self):
        # flows into _to_store -> frontend Thread record
        data = super()._channel_basic_info()
        data["tdb_guest_viewer_only"] = self.tdb_guest_viewer_only
        return data

    def tdb_toggle_guest_viewer(self):
        """Toggle viewer-only mode from the in-call button (internal users)."""
        self.ensure_one()
        self.tdb_guest_viewer_only = not self.tdb_guest_viewer_only
        # push the new value live to every connected client of this channel
        self._bus_send_store(self, {"tdb_guest_viewer_only": self.tdb_guest_viewer_only})
        if self.tdb_guest_viewer_only:
            # demote guests already in the call
            for session in self.sudo().rtc_session_ids.filtered("guest_id"):
                session._update_and_broadcast(
                    {"is_muted": True, "is_camera_on": False, "is_screen_sharing_on": False}
                )
        return self.tdb_guest_viewer_only
