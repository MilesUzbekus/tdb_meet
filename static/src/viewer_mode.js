/** @odoo-module **/
// TDB Meet — режим «гости — только зрители».
// Loaded in BOTH web.assets_backend and mail.assets_public (guest call page).
import { callActionsRegistry } from "@mail/discuss/call/common/call_actions";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";

function isRestrictedGuest(component) {
    const channel = component.rtc?.state?.channel;
    return Boolean(channel?.tdb_guest_viewer_only) && component.store?.self?.type === "guest";
}

// Gate self-media actions for restricted guests. Mutating the registry entry's
// condition at import time is safe: useCallActions() snapshots entries at
// component setup but evaluates `condition` lazily on every render.
for (const id of ["mute", "camera-on", "share-screen", "blur-background"]) {
    const action = callActionsRegistry.get(id, null);
    if (action && typeof action.condition === "function") {
        const origCondition = action.condition;
        action.condition = (component) => origCondition(component) && !isRestrictedGuest(component);
    }
}

// In-call toggle for internal users (creator/admins/colleagues in the call).
callActionsRegistry.add("tdb-guest-viewer-toggle", {
    condition: (component) =>
        component.rtc?.state?.channel &&
        component.store?.self?.type === "partner" &&
        ["group", "channel"].includes(component.rtc.state.channel.channel_type),
    name: (component) =>
        component.rtc.state.channel.tdb_guest_viewer_only
            ? _t("Гости — только зрители: ВКЛ")
            : _t("Гости — только зрители: выкл"),
    isActive: (component) => Boolean(component.rtc.state.channel?.tdb_guest_viewer_only),
    inactiveIcon: "fa-eye-slash",
    icon: "fa-eye",
    activeClass: "text-warning",
    select: async (component) => {
        const channel = component.rtc.state.channel;
        try {
            const value = await component.env.services.orm.call(
                "discuss.channel", "tdb_toggle_guest_viewer", [[channel.id]]
            );
            // local echo; other clients get it via the bus store push
            channel.tdb_guest_viewer_only = value;
        } catch {
            component.env.services.notification?.add(
                _t("Не удалось переключить режим зрителей"), { type: "danger" }
            );
        }
    },
    sequence: 55,
});

// Client-side enforcement for restricted guests: if anything slips through
// (e.g. mic granted on the welcome page before the flag was flipped),
// force-release the media. Server state is already enforced in Python.
export const tdbViewerEnforceService = {
    dependencies: ["discuss.rtc", "mail.store"],
    start(env, services) {
        const rtc = services["discuss.rtc"];
        const store = services["mail.store"];
        setInterval(() => {
            try {
                const channel = rtc.state?.channel;
                if (!channel?.tdb_guest_viewer_only || store.self?.type !== "guest") {
                    return;
                }
                if (rtc.selfSession && !rtc.selfSession.isMute) {
                    rtc.mute();
                }
                if (rtc.state.sendCamera) {
                    rtc.toggleVideo("camera");
                }
                if (rtc.state.sendScreen) {
                    rtc.toggleVideo("screen");
                }
            } catch {
                /* never break the page from an enforcement tick */
            }
        }, 1500);
        return {};
    },
};
registry.category("services").add("tdb_viewer_enforce", tdbViewerEnforceService);
