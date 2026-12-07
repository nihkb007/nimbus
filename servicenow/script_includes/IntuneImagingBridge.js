/**
 * Nimbus bridge to IntuneSync (architecture section 8): named methods only, never the Graph token.
 * bitlockerKey(serial, why): the device's newest BitLocker recovery key from Entra, through IntuneSync's own Graph
 * sign-in (IntuneAjaxProcessor, which already holds BitLockerKey.Read.All), with IntuneSync's credential audit entry.
 * Called only by IntuneImagingProcessor.secret for a job that keeps the user's files, released once to that step.
 * bitlockerKeyById(serial, keyId, names, why) (42): the one recovery key whose id the device sends (the recovery password protector
 * id), only when Entra says it belongs to a device of that serial; for IntuneImagingEnroll.repairSecret, once per repair job.
 * intuneDevice(serial): read only, the Intune devices with that serial and their Entra record (proof a job joined).
 * entraDevicesByName(name), entraDeviceById(deviceId), deviceGroups(objectId): read only, for the old records of a reimaged device.
 * removeFromGroup(groupId, objectId): takes a device object out of one assigned group whose name contains Intune_ (24).
 * Source of truth: servicenow/script_includes/IntuneImagingBridge.js.
 */
var IntuneImagingBridge = Class.create();
IntuneImagingBridge.prototype = {
    initialize: function () {},

    // { key } or { problem } (a sentence for the job's timeline; never the key).
    bitlockerKey: function (serial, why) {
        serial = String(serial || '').replace(/^\s+|\s+$/g, '');
        if (!serial || !/^[A-Za-z0-9 ._\/-]+$/.test(serial)) return { problem: 'The serial number is not usable for a BitLocker lookup' };
        var ajax;
        try { ajax = new IntuneAjaxProcessor(); } catch (e) { return { problem: 'IntuneSync is not installed on this instance' }; }
        var token = ajax._getToken();
        if (!token) return { problem: 'IntuneSync could not sign in to Microsoft: ' + ajax._tokenFailMessage() };
        var get = function (url) {
            var r = new sn_ws.RESTMessageV2();
            r.setEndpoint(url);
            r.setHttpMethod('get');
            r.setHttpTimeout(30000);
            r.setRequestHeader('Authorization', 'Bearer ' + token);
            r.setRequestHeader('Accept', 'application/json');
            r.setRequestHeader('ocp-client-name', 'IntuneSync');
            r.setRequestHeader('ocp-client-version', '1.0');
            var resp = r.execute(), body = String(resp.getBody() || '');
            var json = null;
            try { json = body ? JSON.parse(body) : null; } catch (x) { json = null; }
            return { status: parseInt(resp.getStatusCode(), 10) || 0, json: json };
        };
        // The Intune device with this serial (the one that synced last), then its Entra device ID.
        var dev = get('https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$select=id,azureADDeviceId,serialNumber,lastSyncDateTime&$filter=' +
            encodeURIComponent("serialNumber eq '" + serial.replace(/'/g, "''") + "'"));
        if (dev.status !== 200) return { problem: 'Intune did not answer the device lookup (HTTP ' + dev.status + ')' };
        var list = (dev.json && dev.json.value) || [];
        if (!list.length) return { problem: 'No Intune device has serial ' + serial };
        list.sort(function (a, b) { return String(b.lastSyncDateTime || '').localeCompare(String(a.lastSyncDateTime || '')); });
        var intuneId = String(list[0].id || ''), aad = String(list[0].azureADDeviceId || '');
        if (!aad) return { problem: 'The Intune device has no Entra device ID' };
        var keys = get("https://graph.microsoft.com/v1.0/informationProtection/bitlocker/recoveryKeys?$filter=" + encodeURIComponent("deviceId eq '" + aad + "'"));
        if (keys.status === 404) return { problem: 'Entra holds no BitLocker recovery key for this device' };
        if (keys.status !== 200) return { problem: 'Entra did not answer the recovery key lookup (HTTP ' + keys.status + ')' };
        var kl = (keys.json && keys.json.value) || [];
        if (!kl.length) return { problem: 'Entra holds no BitLocker recovery key for this device' };
        kl.sort(function (a, b) { return String(b.createdDateTime || '').localeCompare(String(a.createdDateTime || '')); });
        // The audit entry comes before the value is read, as IntuneSync does for a person.
        try { ajax._auditCredential('BitLocker Key Released to Nimbus', '', intuneId, String(why || 'Nimbus job').slice(0, 200)); } catch (y) { /* the key is still only for that job */ }
        var one = get('https://graph.microsoft.com/v1.0/informationProtection/bitlocker/recoveryKeys/' + encodeURIComponent(String(kl[0].id)) + '?$select=key');
        if (one.status !== 200 || !one.json || !one.json.key) return { problem: 'Entra did not release the recovery key (HTTP ' + one.status + ')' };
        return { key: String(one.json.key) };
    },

    // (42) { key } or { problem, status } (a sentence for the job's timeline; never the key). The key's own Entra device must be one
    // of this serial's: the Entra device IDs of every Intune record with the serial, and of the Entra devices named as the serial's
    // known device (names: IntuneSync's CMDB name; a device whose Intune record is gone still has its Entra one). status 403: the
    // key belongs to another device; 404: no such key or no device found.
    bitlockerKeyById: function (serial, keyId, names, why) {
        serial = String(serial || '').replace(/^\s+|\s+$/g, '');
        keyId = String(keyId || '').toLowerCase();
        if (!serial || !/^[A-Za-z0-9 ._\/-]+$/.test(serial)) return { problem: 'The serial number is not usable for a BitLocker lookup', status: 404 };
        if (!this._guid(keyId)) return { problem: 'The recovery key id is not valid', status: 404 };
        var ajax;
        try { ajax = new IntuneAjaxProcessor(); } catch (e) { return { problem: 'IntuneSync is not installed on this instance', status: 404 }; }
        var g = this._graph();
        if (g.problem) return { problem: g.problem, status: 404 };
        var mine = {}, any = false, i;
        var dev = g.graph('get', 'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$select=id,azureADDeviceId,serialNumber&$filter=' +
            encodeURIComponent("serialNumber eq '" + serial.replace(/'/g, "''") + "'"));
        if (dev.status !== 200) return { problem: 'Intune did not answer the device lookup (HTTP ' + dev.status + ')', status: 404 };
        var list = (dev.json && dev.json.value) || [];
        for (i = 0; i < list.length; i++) if (this._guid(list[i].azureADDeviceId) && list[i].azureADDeviceId !== '00000000-0000-0000-0000-000000000000') { mine[String(list[i].azureADDeviceId).toLowerCase()] = String(list[i].id || '') || true; any = true; }
        for (var n = 0; n < (names || []).length; n++) {
            var byName = this.entraDevicesByName(names[n]);
            for (i = 0; byName.devices && i < byName.devices.length; i++) if (this._guid(byName.devices[i].deviceId)) { mine[byName.devices[i].deviceId.toLowerCase()] = mine[byName.devices[i].deviceId.toLowerCase()] || true; any = true; }
        }
        if (!any) return { problem: 'Neither Intune nor Microsoft Entra has a device with serial ' + serial, status: 404 };
        var meta = g.graph('get', 'https://graph.microsoft.com/v1.0/informationProtection/bitlocker/recoveryKeys/' + encodeURIComponent(keyId));
        if (meta.status === 404) return { problem: 'Microsoft Entra holds no recovery key with that id', status: 404 };
        if (meta.status !== 200 || !meta.json) return { problem: 'Microsoft Entra did not answer the recovery key lookup (HTTP ' + meta.status + ')', status: 404 };
        if (!mine[String(meta.json.deviceId || '').toLowerCase()]) return { problem: 'That recovery key belongs to another device, not serial ' + serial, status: 403 };
        // The audit entry comes before the value is read, as IntuneSync does for a person.
        var owner = mine[String(meta.json.deviceId || '').toLowerCase()];
        try { ajax._auditCredential('BitLocker Key Released to Nimbus', '', typeof owner === 'string' ? owner : '', String(why || 'Nimbus repair').slice(0, 200)); } catch (y) { /* the key is still only for that job */ }
        var one = g.graph('get', 'https://graph.microsoft.com/v1.0/informationProtection/bitlocker/recoveryKeys/' + encodeURIComponent(keyId) + '?$select=key');
        if (one.status !== 200 || !one.json || !one.json.key) return { problem: 'Microsoft Entra did not release the recovery key (HTTP ' + one.status + ')', status: 404 };
        return { key: String(one.json.key) };
    },

    // { devices: [{ name, serial, joinType, compliance, managed, lastCheckIn, enrolled, os, osVersion, entraId, entraTrust, entraEnabled }] } or { problem }.
    intuneDevice: function (serial) {
        serial = String(serial || '').replace(/^\s+|\s+$/g, '');
        if (!serial || !/^[A-Za-z0-9 ._\/-]+$/.test(serial)) return { problem: 'The serial number is not usable for an Intune lookup' };
        var ajax;
        try { ajax = new IntuneAjaxProcessor(); } catch (e) { return { problem: 'IntuneSync is not installed on this instance' }; }
        var token = ajax._getToken();
        if (!token) return { problem: 'IntuneSync could not sign in to Microsoft: ' + ajax._tokenFailMessage() };
        var get = function (url) {
            var r = new sn_ws.RESTMessageV2();
            r.setEndpoint(url);
            r.setHttpMethod('get');
            r.setHttpTimeout(30000);
            r.setRequestHeader('Authorization', 'Bearer ' + token);
            r.setRequestHeader('Accept', 'application/json');
            r.setRequestHeader('ocp-client-name', 'IntuneSync');
            r.setRequestHeader('ocp-client-version', '1.0');
            var resp = r.execute(), body = String(resp.getBody() || ''), json = null;
            try { json = body ? JSON.parse(body) : null; } catch (x) { json = null; }
            return { status: parseInt(resp.getStatusCode(), 10) || 0, json: json };
        };
        var dev = get('https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$select=deviceName,serialNumber,complianceState,managementState,lastSyncDateTime,enrolledDateTime,operatingSystem,osVersion,azureADDeviceId&$filter=' +
            encodeURIComponent("serialNumber eq '" + serial.replace(/'/g, "''") + "'"));
        if (dev.status !== 200) return { problem: 'Intune did not answer the device lookup (HTTP ' + dev.status + ')' };
        var out = [], list = (dev.json && dev.json.value) || [];
        for (var i = 0; i < list.length && i < 5; i++) {
            var d = list[i], one = { name: String(d.deviceName || ''), serial: String(d.serialNumber || ''), joinType: '', compliance: String(d.complianceState || ''),
                managed: String(d.managementState || ''), lastCheckIn: String(d.lastSyncDateTime || ''), enrolled: String(d.enrolledDateTime || ''), os: String(d.operatingSystem || ''),
                osVersion: String(d.osVersion || ''), entraId: String(d.azureADDeviceId || ''), entraTrust: '', entraEnabled: null };
            if (one.entraId && one.entraId !== '00000000-0000-0000-0000-000000000000') {
                var e = get("https://graph.microsoft.com/v1.0/devices?$select=displayName,trustType,accountEnabled&$filter=" + encodeURIComponent("deviceId eq '" + one.entraId + "'"));
                var ev = e.status === 200 && e.json && e.json.value && e.json.value[0];
                if (ev) { one.entraTrust = String(ev.trustType || ''); one.entraEnabled = ev.accountEnabled === true; one.joinType = ({ AzureAd: 'Microsoft Entra joined', ServerAd: 'Hybrid joined', Workplace: 'Registered' })[one.entraTrust] || one.entraTrust; }
            }
            out.push(one);
        }
        out.sort(function (a, b) { return b.lastCheckIn.localeCompare(a.lastCheckIn); });
        return { devices: out };
    },

    // ---------- Old Entra records after a reimage ((24) groups, (27c) duplicate devices) ----------
    // IntuneSync's own Microsoft sign-in, as above; the token never leaves this Script Include. { graph } or { problem }.
    _graph: function () {
        var ajax;
        try { ajax = new IntuneAjaxProcessor(); } catch (e) { return { problem: 'IntuneSync is not installed on this instance' }; }
        var token = ajax._getToken();
        if (!token) return { problem: 'IntuneSync could not sign in to Microsoft: ' + ajax._tokenFailMessage() };
        var call = function (method, url) {
            var r = new sn_ws.RESTMessageV2();
            r.setEndpoint(url);
            r.setHttpMethod(method);
            r.setHttpTimeout(30000);
            r.setRequestHeader('Authorization', 'Bearer ' + token);
            r.setRequestHeader('Accept', 'application/json');
            r.setRequestHeader('ocp-client-name', 'IntuneSync');
            r.setRequestHeader('ocp-client-version', '1.0');
            var resp = r.execute(), body = String(resp.getBody() || ''), json = null;
            try { json = body ? JSON.parse(body) : null; } catch (x) { json = null; }
            return { status: parseInt(resp.getStatusCode(), 10) || 0, json: json };
        };
        return { graph: call };
    },
    _guid: function (v) { return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(String(v || '')); },
    _isIntuneGroup: function (name) { return String(name || '').toLowerCase().indexOf('intune_') >= 0; },
    _isDynamic: function (groupTypes) { return !!groupTypes && String(groupTypes).indexOf('DynamicMembership') >= 0; },
    _entraRow: function (d) {
        return { objectId: String(d.id || ''), deviceId: String(d.deviceId || ''), name: String(d.displayName || ''), trust: String(d.trustType || ''),
            enabled: d.accountEnabled === true, registered: String(d.registrationDateTime || ''), lastSignIn: String(d.approximateLastSignInDateTime || ''),
            os: String(d.operatingSystem || ''), osVersion: String(d.operatingSystemVersion || ''), managed: d.isManaged === true };
    },
    ENTRA_SELECT: 'id,deviceId,displayName,trustType,accountEnabled,registrationDateTime,approximateLastSignInDateTime,operatingSystem,operatingSystemVersion,isManaged',

    // { devices: [entraRow] } or { problem }: the Microsoft Entra devices with this exact display name (at most 50).
    entraDevicesByName: function (name) {
        name = String(name || '').replace(/^\s+|\s+$/g, '');
        if (!name || !/^[A-Za-z0-9 ._-]{1,64}$/.test(name)) return { problem: 'The device name is not usable for a Microsoft Entra lookup' };
        var g = this._graph();
        if (g.problem) return g;
        var r = g.graph('get', 'https://graph.microsoft.com/v1.0/devices?$top=50&$select=' + this.ENTRA_SELECT + '&$filter=' + encodeURIComponent("displayName eq '" + name.replace(/'/g, "''") + "'"));
        if (r.status !== 200) return { problem: 'Microsoft Entra did not answer the device lookup (HTTP ' + r.status + ')' };
        var out = [], list = (r.json && r.json.value) || [];
        for (var i = 0; i < list.length; i++) out.push(this._entraRow(list[i]));
        return { devices: out };
    },

    // { device: entraRow or null } or { problem }: the Microsoft Entra device with this device ID (Intune's azureADDeviceId).
    entraDeviceById: function (deviceId) {
        if (!this._guid(deviceId) || deviceId === '00000000-0000-0000-0000-000000000000') return { device: null };
        var g = this._graph();
        if (g.problem) return g;
        var r = g.graph('get', 'https://graph.microsoft.com/v1.0/devices?$select=' + this.ENTRA_SELECT + '&$filter=' + encodeURIComponent("deviceId eq '" + deviceId + "'"));
        if (r.status !== 200) return { problem: 'Microsoft Entra did not answer the device lookup (HTTP ' + r.status + ')' };
        var v = r.json && r.json.value && r.json.value[0];
        return { device: v ? this._entraRow(v) : null };
    },

    // { groups: [{ id, name, dynamic }] } or { problem }: the groups a Microsoft Entra device object is directly in whose name
    // contains Intune_ (any case). dynamic: its membership is a rule, so it cannot be removed and recomputes by itself.
    deviceGroups: function (objectId) {
        if (!this._guid(objectId)) return { problem: 'The Microsoft Entra object ID is not valid' };
        var g = this._graph();
        if (g.problem) return g;
        var url = 'https://graph.microsoft.com/v1.0/devices/' + objectId + '/memberOf/microsoft.graph.group?$select=id,displayName,groupTypes&$top=999', out = [], pages = 0;
        while (url && pages++ < 10) {
            var r = g.graph('get', url);
            if (r.status !== 200) return { problem: 'Microsoft Entra did not list the device\'s groups (HTTP ' + r.status + ')' };
            var list = (r.json && r.json.value) || [];
            for (var i = 0; i < list.length; i++) {
                if (!this._isIntuneGroup(list[i].displayName)) continue;
                out.push({ id: String(list[i].id || ''), name: String(list[i].displayName || ''), dynamic: this._isDynamic(list[i].groupTypes) });
            }
            url = r.json && r.json['@odata.nextLink'] ? String(r.json['@odata.nextLink']) : '';
        }
        return { groups: out };
    },

    // { removed: true } or { problem }: takes one Microsoft Entra device object out of one group. Only an assigned group whose
    // name contains Intune_ (read again from Entra here, whatever the caller says); dynamic groups are refused.
    removeFromGroup: function (groupId, objectId) {
        if (!this._guid(groupId) || !this._guid(objectId)) return { problem: 'The group or object ID is not valid' };
        var g = this._graph();
        if (g.problem) return g;
        var gr = g.graph('get', 'https://graph.microsoft.com/v1.0/groups/' + groupId + '?$select=id,displayName,groupTypes');
        if (gr.status !== 200 || !gr.json) return { problem: 'Microsoft Entra did not answer the group lookup (HTTP ' + gr.status + ')' };
        if (!this._isIntuneGroup(gr.json.displayName)) return { problem: 'Only groups whose name contains Intune_ are changed here' };
        if (this._isDynamic(gr.json.groupTypes)) return { problem: 'A dynamic group cannot be changed; it recomputes by itself' };
        var d = g.graph('delete', 'https://graph.microsoft.com/v1.0/groups/' + groupId + '/members/' + objectId + '/$ref');
        if (d.status === 204) return { removed: true };
        if (d.status === 404) return { problem: 'The device was no longer a direct member of this group' };
        if (d.status === 403) return { problem: 'IntuneSync is not allowed to change this group (HTTP 403)' };
        return { problem: 'Microsoft Entra did not remove it (HTTP ' + d.status + ')' };
    },

    type: 'IntuneImagingBridge'
};
