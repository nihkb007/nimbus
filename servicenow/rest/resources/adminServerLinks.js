// Nimbus REST resource: POST /v1/admin/server-links (Admin server links). Signed-in Nimbus Admin (x_intune_imaging_admin), checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminServerLinks', request, response);
})(request, response);
