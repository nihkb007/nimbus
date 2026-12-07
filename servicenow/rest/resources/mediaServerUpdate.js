// Nimbus REST resource: POST /v1/media/server-update (Update Now for a Nimbus Server). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaServerUpdate', request, response);
})(request, response);
