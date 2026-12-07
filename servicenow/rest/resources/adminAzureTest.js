// Nimbus REST resource: POST /v1/admin/azure/test (Admin Azure test). Signed-in Nimbus Admin (x_intune_imaging_admin), checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminAzureTest', request, response);
})(request, response);
