// Nimbus REST resource: POST /v1/admin/credentials/{name} (Admin replace credential). Signed-in Nimbus Admin (x_intune_imaging_admin), checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminCredential', request, response);
})(request, response);
