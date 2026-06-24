# -*- coding: utf-8 -*-
from odoo import models


class DiscussChannelRtcSession(models.Model):
    _inherit = "discuss.channel.rtc.session"

    def _update_and_broadcast(self, values):
        # the single server-side mutation point for call state (both the guest
        # and the logged-user branches of /mail/rtc/session/update_and_broadcast
        # funnel here, and the model has no ACL for non-admins -> no bypass)
        if self.guest_id and self.channel_id.tdb_guest_viewer_only:
            values = dict(values)
            values["is_camera_on"] = False
            values["is_screen_sharing_on"] = False
            values["is_muted"] = True
        return super()._update_and_broadcast(values)
