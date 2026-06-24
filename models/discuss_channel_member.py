# -*- coding: utf-8 -*-
from odoo import models


class DiscussChannelMember(models.Model):
    _inherit = "discuss.channel.member"

    def _rtc_join_call(self, store=None, check_rtc_session_ids=None, camera=False):
        restricted = bool(self.guest_id) and self.channel_id.tdb_guest_viewer_only
        if restricted:
            camera = False
        res = super()._rtc_join_call(
            store=store, check_rtc_session_ids=check_rtc_session_ids, camera=camera
        )
        if restricted and self.rtc_session_ids:
            self.rtc_session_ids.sudo()._update_and_broadcast({"is_muted": True})
        return res
