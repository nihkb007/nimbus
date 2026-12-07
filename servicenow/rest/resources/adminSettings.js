// Nimbus REST resource: GET /v1/admin/settings (Admin settings). Signed-in Nimbus Admin (x_intune_imaging_admin), checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSettings', request, response);
})(request, response);
