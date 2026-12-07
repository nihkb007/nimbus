// Nimbus REST resource: POST /v1/admin/settings (Admin save settings). Signed-in Nimbus Admin (x_intune_imaging_admin), checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSave', request, response);
})(request, response);
