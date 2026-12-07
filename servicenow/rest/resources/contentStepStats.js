// Nimbus REST resource: GET /v1/content/steps/stats (Step library usage and run statistics). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentStepStats', request, response);
})(request, response);
